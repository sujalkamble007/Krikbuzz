// Read-only production probe. Run explicitly with node apps/api/acceptance.cjs
const WS = require("ws");
const origin = "https://www.twelfthman.tech";
const server = "wss://krikbuzz-live-api-sujal.fly.dev/ws?matchId=demo&since=";
async function get(path) {
  const r = await fetch(origin + "/api/" + path, {
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw Error(path + " " + r.status);
  return r.json();
}
async function cursor() {
  return (await get("matches")).matches.find((m) => m.id === "demo").lastSeq;
}
const commentary = {};
const errors = [];
function listen(since, receive) {
  const ws = new WS(server + since, { origin, handshakeTimeout: 12000 });
  ws.on("error", (e) => errors.push(e.message));
  ws.on("message", (raw) => {
    const now = Date.now();
    const b = JSON.parse(raw);
    if (b.type === "commentary") commentary[b.seq] = b.source;
    if (b.type === "ball") receive(b, now);
  });
  return ws;
}
async function run() {
  const start = await cursor();
  const clients = Array.from({ length: 50 }, () => ({ seq: [], time: [] }));
  let base;
  const balls = new Map();
  const sockets = clients.map((c) =>
    listen(start, (b, t) => {
      if (base === undefined || b.seq <= base || b.seq > base + 100) return;
      c.seq.push(b.seq);
      c.time.push(t);
      balls.set(b.seq, b);
    }),
  );
  await Promise.all(
    sockets.map(
      (ws) =>
        new Promise((resolve, reject) =>
          ws.once("open", resolve).once("error", reject),
        ),
    ),
  );
  base = (await cursor()) + 1;
  console.log("50 connections open, first measured seq", base + 1);
  const deadline = Date.now() + 330000;
  while (
    Date.now() < deadline &&
    !clients.every((c) => c.seq.includes(base + 100))
  )
    await new Promise((r) => setTimeout(r, 300));
  await new Promise((r) => setTimeout(r, 6000));
  sockets.forEach((ws) => ws.close());
  const history = (await get("matches/demo/balls?since=" + base)).balls;
  const expected = Array.from({ length: 100 }, (_, i) => base + i + 1);
  const times = expected.map((n) => Date.parse(balls.get(n)?.createdAt));
  const lags = clients
    .flatMap((c) => c.time.map((t, i) => t - times[c.seq[i] - base - 1]))
    .sort((a, b) => a - b);
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  const spreads = expected
    .map((n) => clients.map((c) => c.time[c.seq.indexOf(n)]))
    .map((ts) => Math.max(...ts) - Math.min(...ts));
  const result = {
    ai: expected.filter((n) => commentary[n] === "ai").length,
    fallback: expected.filter((n) => commentary[n] === "fallback").length,
    base,
    errors,
    receipts: lags.length,
    exactStreams: clients.filter(
      (c) => JSON.stringify(c.seq) === JSON.stringify(expected),
    ).length,
    historyMatches: expected.filter(
      (n, i) =>
        history[i]?.seq === n &&
        balls.has(n) &&
        JSON.stringify(history[i].score) === JSON.stringify(balls.get(n).score),
    ).length,
    p50: lags[2499],
    p95: lags[4749],
    p99: lags[4949],
    min: lags[0],
    max: lags.at(-1),
    late: lags.filter((t) => t >= 1000).length,
    maxSpread: Math.max(...spreads),
    maxGap: Math.max(...gaps),
    longGaps: gaps.filter((t) => t > 3000).length,
  };
  console.log(JSON.stringify(result));
  const fs = require("node:fs");
  fs.writeFileSync(
    "acceptance-receipts.json",
    JSON.stringify({ result, times, clients, commentary }),
    { flag: "wx" },
  );
  process.exit(
    result.ai === 100 &&
      result.exactStreams === 50 &&
      result.historyMatches === 100 &&
      !errors.length &&
      result.min >= 0 &&
      result.max < 1000 &&
      result.maxGap <= 3000
      ? 0
      : 1,
  );
}
run().catch((e) => {
  console.error(e.message);
  process.exit(2);
});
