export interface OfflineScorecardSnapshot {
  matchId: string;
  roundNo: number | null;
  inningsNo: number | null;
  battingTeamShortName: string | null;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number | null;
  lastSeq: number;
  syncedAt: string;
}

const DB_NAME = "twelfthman-offline";
const DB_VERSION = 1;
const STORE_NAME = "scorecards";
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isNullablePositiveSafeInt(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" && Number.isSafeInteger(value) && value >= 1)
  );
}

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_TIMESTAMP_PATTERN.test(value)) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

export function validateScorecardSnapshot(
  value: unknown,
): OfflineScorecardSnapshot | null {
  if (!isRecord(value)) return null;

  if (typeof value.matchId !== "string" || value.matchId.trim().length === 0) {
    return null;
  }
  if (!isNullablePositiveSafeInt(value.roundNo)) {
    return null;
  }
  if (!isNullablePositiveSafeInt(value.inningsNo)) {
    return null;
  }
  if (
    value.battingTeamShortName !== null &&
    (typeof value.battingTeamShortName !== "string" ||
      value.battingTeamShortName.trim().length === 0)
  ) {
    return null;
  }
  if (!isNonNegativeSafeInt(value.runs)) {
    return null;
  }
  if (!isNonNegativeSafeInt(value.wickets) || value.wickets > 10) {
    return null;
  }
  if (typeof value.overs !== "string" || value.overs.trim().length === 0) {
    return null;
  }
  if (
    value.runRate !== null &&
    (typeof value.runRate !== "number" ||
      !Number.isFinite(value.runRate) ||
      value.runRate < 0)
  ) {
    return null;
  }
  if (!isNonNegativeSafeInt(value.lastSeq)) {
    return null;
  }
  if (!isValidIsoTimestamp(value.syncedAt)) {
    return null;
  }

  return {
    matchId: value.matchId,
    roundNo: value.roundNo,
    inningsNo: value.inningsNo,
    battingTeamShortName: value.battingTeamShortName,
    runs: value.runs,
    wickets: value.wickets,
    overs: value.overs,
    runRate: value.runRate,
    lastSeq: value.lastSeq,
    syncedAt: value.syncedAt,
  };
}

function getIndexedDb(): IDBFactory | null {
  const candidate = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  if (!candidate || typeof candidate.open !== "function") {
    return null;
  }
  return candidate;
}

function openScorecardDb(): Promise<IDBDatabase | null> {
  const idb = getIndexedDb();
  if (!idb) return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      const request = idb.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "matchId" });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveScorecardSnapshot(
  snapshot: OfflineScorecardSnapshot,
): Promise<boolean> {
  const validated = validateScorecardSnapshot(snapshot);
  if (!validated) return false;

  const db = await openScorecardDb();
  if (!db) return false;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // Ignore close errors after transaction finishes.
      }
      resolve(result);
    };

    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      // Serialize comparison and write so a slower tab cannot overwrite a
      // newer scorecard with an older sequence.
      const currentRequest = store.get(validated.matchId);
      currentRequest.onsuccess = () => {
        const current = validateScorecardSnapshot(currentRequest.result);
        if (
          current &&
          (current.lastSeq > validated.lastSeq ||
            (current.lastSeq === validated.lastSeq &&
              Date.parse(current.syncedAt) > Date.parse(validated.syncedAt)))
        )
          return;
        const putRequest = store.put(validated);
        putRequest.onerror = () => finish(false);
      };
      currentRequest.onerror = () => finish(false);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

export async function loadScorecardSnapshot(
  matchId: string,
): Promise<OfflineScorecardSnapshot | null> {
  if (typeof matchId !== "string" || matchId.trim().length === 0) {
    return null;
  }

  const db = await openScorecardDb();
  if (!db) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: OfflineScorecardSnapshot | null) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // Ignore close errors after transaction finishes.
      }
      resolve(result);
    };

    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const getRequest = store.get(matchId);

      getRequest.onsuccess = () =>
        finish(validateScorecardSnapshot(getRequest.result));
      getRequest.onerror = () => finish(null);
      tx.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}
