import { Inject, Injectable, OnModuleDestroy } from "@nestjs/common";
import type { Server, IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer } from "ws";
import { APP_ENV, type AppEnvironment } from "../config/environment";

@Injectable()
export class SocketProbe implements OnModuleDestroy {
  private readonly wss = new WebSocketServer({
    noServer: true,
    maxPayload: 1024,
  });
  private server?: Server;

  constructor(@Inject(APP_ENV) private readonly env: AppEnvironment) {}

  attach(server: Server) {
    this.server = server;
    server.on("upgrade", this.upgrade);
  }

  private readonly upgrade = (
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) => {
    let url: URL;
    try {
      url = new URL(request.url ?? "/", "http://localhost");
    } catch {
      this.reject(socket, 400, "Bad Request");
      return;
    }
    const since = url.searchParams.get("since");
    if (url.pathname !== "/ws") {
      this.reject(socket, 404, "Not Found");
      return;
    }
    if (
      request.headers.origin &&
      !this.env.origins.includes(request.headers.origin)
    ) {
      this.reject(socket, 403, "Forbidden");
      return;
    }
    if (
      url.searchParams.get("matchId") !== "demo" ||
      since === null ||
      !/^\d+$/.test(since) ||
      !Number.isSafeInteger(Number(since))
    ) {
      this.reject(socket, 400, "Bad Request");
      return;
    }
    this.wss.handleUpgrade(request, socket, head, (ws) => {
      ws.on("error", () => {});
      ws.send(JSON.stringify({ type: "ready" }));
    });
  };

  private reject(socket: Duplex, status: number, reason: string) {
    if (!socket.destroyed) {
      socket.end(
        "HTTP/1.1 " +
          status +
          " " +
          reason +
          "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
      );
    }
  }

  onModuleDestroy() {
    this.server?.off("upgrade", this.upgrade);
    for (const socket of this.wss.clients) socket.terminate();
    this.wss.close();
  }
}
