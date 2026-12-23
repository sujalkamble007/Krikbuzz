import type { AppEnvironment } from "../src/config/environment";
import type { MatchOutboxService } from "../src/modules/matches/match-outbox.service";
import { MatchSimulatorService } from "../src/modules/matches/match-simulator.service";
import type { MatchesService } from "../src/modules/matches/matches.service";
import type { AdvanceResult } from "../src/modules/matches/matches.types";

describe("MatchSimulatorService cadence", () => {
  beforeEach(() => jest.useFakeTimers({ now: 0 }));
  afterEach(() => jest.useRealTimers());

  it("schedules against the persisted due time even when a ball transaction takes time", async () => {
    const advanceDelivery = jest.fn(async (): Promise<AdvanceResult> => {
      const createdAt = new Date().toISOString();
      await new Promise((resolve) => setTimeout(resolve, 700));
      return {
        advanced: true,
        ball: {
          type: "ball",
          seq: 1,
          matchId: "demo",
          roundNo: 1,
          innings: 1,
          over: 1,
          ball: 1,
          batRuns: 1,
          extraRuns: 0,
          extraType: null,
          isLegal: true,
          isWicket: false,
          dismissalKind: null,
          score: { runs: 1, wickets: 0, overs: "0.1", runRate: 6 },
          createdAt,
        },
        roundNo: 1,
        roundRolledOver: false,
        inningsCompleted: false,
        overCompleted: false,
        closedOverId: null,
      };
    });
    const onBallCommitted = jest.fn();
    const simulator = new MatchSimulatorService(
      { simulatorEnabled: true, simulatorIntervalMs: 2000 } as AppEnvironment,
      { advanceDelivery } as unknown as MatchesService,
      { onBallCommitted } as unknown as MatchOutboxService,
    );
    simulator.onModuleInit();
    await jest.advanceTimersByTimeAsync(2699);
    expect(onBallCommitted).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(onBallCommitted).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1300);
    expect(advanceDelivery).toHaveBeenCalledTimes(2);
    simulator.onModuleDestroy();
  });

  it("honors a competing scheduler's next due slot without waiting a full interval", async () => {
    const advanceDelivery = jest.fn(async (): Promise<AdvanceResult> => ({
      advanced: false,
      reason: "not_due",
      nextDueAt: new Date(Date.now() + 250),
    }));
    const onBallCommitted = jest.fn();
    const simulator = new MatchSimulatorService(
      { simulatorEnabled: true, simulatorIntervalMs: 2000 } as AppEnvironment,
      { advanceDelivery } as unknown as MatchesService,
      { onBallCommitted } as unknown as MatchOutboxService,
    );
    simulator.onModuleInit();
    await jest.advanceTimersByTimeAsync(2249);
    expect(advanceDelivery).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(advanceDelivery).toHaveBeenCalledTimes(2);
    expect(onBallCommitted).not.toHaveBeenCalled();
    simulator.onModuleDestroy();
  });
});
