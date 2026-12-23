// Read-only match checks, including a disconnected client and public questions.
const WS = require("ws");
const origin = "https://www.twelfthman.tech";
const api = origin + "/api/";
const prefix = "matches/demo/";
const get = async (path, question) => {
  const r = await fetch(api + path, {
    signal: AbortSignal.timeout(15000),
    ...(question
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question }),
        }
      : {}),
  });
  if (!r.ok) throw Error(path + " " + r.status);
  return r.json();
};
const cursor = async () =>
  (await get("matches")).matches.find((m) => m.id === "demo").lastSeq;
function receive(since, end) {
  return new Promise((resolve, reject) => {
    const ws = new WS(
      "wss://krikbuzz-live-api-sujal.fly.dev/ws?matchId=demo&since=" + since,
      { origin },
    );
    const ids = [];
    const timer = setTimeout(() => {
      ws.terminate();
      reject(Error("replay timed out"));
    }, 20000);
    ws.on("error", reject);
    ws.on("message", (msg) => {
      const b = JSON.parse(msg);
      if (b.type !== "ball") return;
      ids.push(b.seq);
      if (b.seq >= end) {
        clearTimeout(timer);
        ws.close();
        resolve(ids);
      }
    });
  });
}
async function main() {
  const summary = { date: new Date(), health: await get("health") };
  const n = await cursor();
  const [last] = await receive(n, n + 1);
  await new Promise((r) => setTimeout(r, 10500));
  const until = await cursor();
  const ids = await receive(last, until + 2);
  summary.reconnect = {
    last,
    until,
    ids,
    ordered: until > last && ids.every((id, i) => id === last + i + 1),
  };
  const { balls } = await get(prefix + "balls?since=" + (n - 200));
  let state,
    checked = 0,
    incorrect = [],
    rounds = new Set(),
    extras = 0;
  for (const b of balls) {
    rounds.add(b.roundNo);
    if (state?.round !== b.roundNo || state.innings !== b.innings) {
      state = {
        round: b.roundNo,
        innings: b.innings,
        runs: 0,
        wickets: 0,
        legal: 0,
        skip: b === balls[0],
      };
    }
    if (state.skip) continue;
    state.runs += b.batRuns + b.extraRuns;
    state.wickets += Number(b.isWicket);
    state.legal += Number(b.isLegal);
    if (!b.isLegal) extras++;
    const rate = state.legal
      ? Math.round((state.runs * 600) / state.legal) / 100
      : null;
    if (
      b.score.runs !== state.runs ||
      b.score.wickets !== state.wickets ||
      b.score.overs !== Math.floor(state.legal / 6) + "." + (state.legal % 6) ||
      b.score.runRate !== rate
    )
      incorrect.push(b.seq);
    checked++;
  }
  summary.history = {
    from: balls[0].seq,
    to: balls.at(-1).seq,
    contiguous: balls.every((b, i) => b.seq === n - 199 + i),
    rounds: [...rounds],
    checked,
    extras,
    incorrect,
  };
  summary.leaderboard = Array.isArray(
    (await get(prefix + "leaderboard")).entries,
  );
  const rows = await get(prefix + "summaries");
  summary.highlights = (rows.summaries ?? rows).map(
    (x) => x.highlights?.length,
  );
  console.log(JSON.stringify(summary));
  for (const question of [
    "Who is the top scorer?",
    "Who will win tomorrow?",
    "Who will be the top scorer tomorrow?",
    "What is the score of the football game?",
  ]) {
    const { answer } = await get(prefix + "ask", question);
    console.log(JSON.stringify({ question, answer }));
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
