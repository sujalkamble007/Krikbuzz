import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { type PrismaClient } from "@krikbuzz/database";
import { ECDH } from "node:crypto";
import webPush from "web-push";
import { z } from "zod";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { PRISMA_CLIENT } from "../auth";
import type { BallEventPayload } from "../matches/matches.types";

const endpointSchema = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      (url.hostname === "fcm.googleapis.com" ||
        url.hostname === "updates.push.services.mozilla.com" ||
        url.hostname === "web.push.apple.com" ||
        url.hostname.endsWith(".push.apple.com") ||
        url.hostname.endsWith(".notify.windows.com"))
    );
  });

const subscriptionSchema = z
  .object({
    endpoint: endpointSchema,
    keys: z
      .object({
        p256dh: z
          .string()
          .regex(/^[A-Za-z0-9_-]+$/)
          .length(87),
        auth: z
          .string()
          .regex(/^[A-Za-z0-9_-]+$/)
          .length(22),
      })
      .strict(),
  })
  .strict()
  .refine(({ keys }) => {
    try {
      const publicKey = Buffer.from(keys.p256dh, "base64url");
      const auth = Buffer.from(keys.auth, "base64url");
      return (
        publicKey.length === 65 &&
        publicKey[0] === 4 &&
        publicKey.toString("base64url") === keys.p256dh &&
        auth.length === 16 &&
        auth.toString("base64url") === keys.auth &&
        Boolean(ECDH.convertKey(publicKey, "prime256v1"))
      );
    } catch {
      return false;
    }
  });

@Injectable()
export class PushService {
  constructor(
    @Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnvironment,
  ) {}

  private details() {
    const { vapidPublicKey, vapidPrivateKey, vapidSubject } = this.env;
    if (!vapidPublicKey || !vapidPrivateKey || !vapidSubject) return null;
    return {
      publicKey: vapidPublicKey,
      privateKey: vapidPrivateKey,
      subject: vapidSubject,
    };
  }

  publicKey() {
    const details = this.details();
    if (!details)
      throw new ServiceUnavailableException("Push notifications unavailable");
    return { publicKey: details.publicKey };
  }

  async subscribe(userId: string, input: unknown) {
    this.publicKey();
    const parsed = subscriptionSchema.safeParse(input);
    if (!parsed.success)
      throw new BadRequestException("Invalid push subscription");
    const { endpoint, keys } = parsed.data;
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const existing = await tx.pushSubscription.findUnique({
        where: { endpoint },
      });
      if (existing && existing.userId !== userId) {
        throw new ConflictException("Subscription already registered");
      }
      if (
        !existing &&
        (await tx.pushSubscription.count({ where: { userId } })) >= 5
      ) {
        throw new ConflictException("Device subscription limit reached");
      }
      const demo = await tx.match.findUnique({
        where: { id: "demo" },
        select: { lastSeq: true },
      });
      const stored = await tx.pushSubscription.upsert({
        where: { endpoint },
        create: { endpoint, userId, ...keys, lastSeq: demo?.lastSeq ?? 0n },
        update: {},
      });
      if (stored.userId !== userId)
        throw new ConflictException("Subscription already registered");
      await tx.pushSubscription.updateMany({
        where: { endpoint, userId },
        data: keys,
      });
    });
    return { subscribed: true };
  }

  async unsubscribe(userId: string, input: unknown) {
    const parsed = z
      .object({ endpoint: endpointSchema })
      .strict()
      .safeParse(input);
    if (!parsed.success)
      throw new BadRequestException("Invalid push subscription");
    await this.prisma.pushSubscription.deleteMany({
      where: { endpoint: parsed.data.endpoint, userId },
    });
    return { subscribed: false };
  }

  async sendWicket(ball: BallEventPayload) {
    const details = this.details();
    if (!details || !ball.isWicket || ball.matchId !== "demo") return;
    const seq = BigInt(ball.seq);
    let cursor: string | undefined;
    let retry = false;
    for (;;) {
      const rows = await this.prisma.pushSubscription.findMany({
        where: {
          lastSeq: { lt: seq },
          ...(cursor ? { endpoint: { gt: cursor } } : {}),
        },
        orderBy: { endpoint: "asc" },
        take: 25,
      });
      if (!rows.length) break;
      await Promise.all(
        rows.map(async (row) => {
          try {
            await webPush.sendNotification(
              {
                endpoint: row.endpoint,
                keys: { p256dh: row.p256dh, auth: row.auth },
              },
              JSON.stringify({
                title: "Wicket!",
                body: `Score ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs} ov)`,
                url: "/matches/demo",
                tag: `wicket-${ball.seq}`,
              }),
              {
                vapidDetails: details,
                TTL: 60,
                timeout: 5000,
                topic: `wicket-${ball.seq}`,
              },
            );
            await this.prisma.pushSubscription.updateMany({
              where: {
                endpoint: row.endpoint,
                userId: row.userId,
                lastSeq: { lt: seq },
              },
              data: { lastSeq: seq },
            });
          } catch (error) {
            const status =
              typeof error === "object" &&
              error !== null &&
              "statusCode" in error
                ? error.statusCode
                : undefined;
            if (status === 404 || status === 410) {
              await this.prisma.pushSubscription.deleteMany({
                where: { endpoint: row.endpoint, userId: row.userId },
              });
            } else {
              retry = true;
            }
          }
        }),
      );
      cursor = rows.at(-1)?.endpoint;
    }
    if (retry) throw new Error("Push delivery temporarily unavailable");
  }
}
