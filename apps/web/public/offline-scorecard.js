(() => {
  const status = document.getElementById("status");
  const section = document.getElementById("scorecard");
  const showUnavailable = () => {
    status.textContent = "No saved score for this match. Reconnect to load it.";
  };
  const reload = () => window.location.reload();
  document.getElementById("retry").addEventListener("click", reload);
  window.addEventListener("online", reload, { once: true });
  const match = /^\/matches\/([^/]+)\/?$/.exec(window.location.pathname);
  if (!match || !window.indexedDB) {
    showUnavailable();
    return;
  }
  let matchId;
  try {
    matchId = decodeURIComponent(match[1]);
    const request = indexedDB.open("twelfthman-offline", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("scorecards")) {
        db.createObjectStore("scorecards", { keyPath: "matchId" });
      }
    };
    request.onerror = showUnavailable;
    request.onblocked = showUnavailable;
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction("scorecards", "readonly");
      const record = transaction.objectStore("scorecards").get(matchId);
      transaction.oncomplete = () => db.close();
      transaction.onabort = () => db.close();
      record.onerror = showUnavailable;
      record.onsuccess = () => {
        const saved = record.result;
        if (
          !saved ||
          saved.matchId !== matchId ||
          !Number.isSafeInteger(saved.runs) ||
          saved.runs < 0 ||
          !Number.isSafeInteger(saved.wickets) ||
          saved.wickets < 0 ||
          saved.wickets > 10 ||
          typeof saved.overs !== "string" ||
          !Number.isFinite(Date.parse(saved.syncedAt))
        ) {
          showUnavailable();
          return;
        }
        document.getElementById("match-label").textContent = [
          saved.battingTeamShortName,
          saved.roundNo && `Round ${saved.roundNo}`,
          saved.inningsNo && `Innings ${saved.inningsNo}`,
        ]
          .filter(Boolean)
          .join(" · ");
        document.getElementById("score").textContent =
          `${saved.runs}/${saved.wickets}`;
        document.getElementById("overs").textContent =
          `${saved.overs} overs${Number.isFinite(saved.runRate) ? ` · CRR ${saved.runRate.toFixed(2)}` : ""}`;
        document.getElementById("sync-time").textContent =
          `Last synchronized: ${new Date(saved.syncedAt).toLocaleString()}`;
        status.textContent = "Showing the last saved score.";
        section.hidden = false;
      };
    };
  } catch {
    showUnavailable();
  }
})();
