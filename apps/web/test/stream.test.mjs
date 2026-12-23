import test from "node:test";
import assert from "node:assert/strict";
import { createMatchSocketClient } from "../src/lib/ws-client.ts";
const ball = (seq) => ({ type: "ball", seq, matchId: "demo" });
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
function setup(t, config = {}) {
  const sessions = [],
    seen = [],
    states = [];
  class Socket {
    static OPEN = 1;
    static CONNECTING = 0;
    readyState = 1;
    constructor(url) {
      this.url = url;
      sessions.push(this);
    }
    close() {
      this.readyState = 3;
    }
    emit(payload) {
      this.onmessage?.({ data: JSON.stringify(payload) });
    }
  }
  const client = createMatchSocketClient({
    matchId: "demo",
    initialSeq: 7,
    WebSocketImpl: Socket,
    urlBuilder: (_, seq) => String(seq),
    onStateChange: (s) => states.push(s),
    baseReconnectDelayMs: 1,
    maxReconnectDelayMs: 1,
    fetchHistory: async () => [ball(8), ball(9)],
    applyBalls: (batch, replay) => {
      seen.push(...batch.map((b) => [b.seq, replay]));
      return true;
    },
    ...config,
  });
  t.after(() => client.close());
  return { sessions, client, seen, states };
}
test("apply REST history in order before live, ignore duplicate and ancillary frames", async (t) => {
  const { client, sessions, seen } = setup(t);
  await tick();
  const socket = sessions[0];
  assert.equal(socket.url, "9");
  socket.onopen();
  socket.emit(ball(9));
  socket.emit({ type: "summary", seq: 200 });
  socket.emit(ball(10));
  assert.deepEqual(seen, [
    [8, true],
    [9, true],
    [10, false],
  ]);
  assert.equal(client.getLastSeq(), 10);
});
test("validation rejects the batch before advancing any cursor", async (t) => {
  const { client, sessions } = setup(t, {
    applyBalls: () => false,
    maxReconnectAttempts: 0,
  });
  await tick();
  assert.equal(client.getLastSeq(), 7);
  assert.equal(sessions.length, 0);
});
test("replay gaps and wrong-room records never advance the cursor", async (t) => {
  for (const invalid of [[ball(9)], [{ ...ball(8), matchId: "other" }]]) {
    const { client, sessions } = setup(t, {
      fetchHistory: async () => invalid,
      maxReconnectAttempts: 0,
    });
    await tick();
    assert.equal(client.getLastSeq(), 7);
    assert.equal(sessions.length, 0);
  }
});
test("reconnect after a gap begins at the last accepted sequence", async (t) => {
  const { client, sessions } = setup(t, {
    fetchHistory: async (since) =>
      since === 7 ? [ball(8)] : [ball(9), ball(10)],
  });
  await tick();
  sessions[0].onopen();
  sessions[0].emit(ball(10));
  assert.equal(client.getLastSeq(), 8);
  await tick();
  assert.equal(sessions[1].url, "10");
});
test("closing during replay invalidates stale responses", async (t) => {
  const { client, sessions, seen } = setup(t);
  client.close();
  await tick();
  assert.equal(client.getLastSeq(), 7);
  assert.deepEqual(seen, []);
  assert.equal(sessions.length, 0);
});
test("a silent socket cannot remain marked live", async (t) => {
  const { sessions, client } = setup(t, {
    stallMs: 10,
    maxReconnectAttempts: 0,
  });
  await tick();
  sessions[0].onopen();
  sessions[0].emit(ball(10));
  assert.equal(client.getState(), "connected");
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(client.getState(), "closed");
});
test("non-ball inbound frames keep a healthy socket alive past stallMs", async (t) => {
  const { sessions, client } = setup(t, {
    stallMs: 25,
    maxReconnectAttempts: 0,
  });
  await tick();
  const socket = sessions[0];
  socket.onopen();
  await new Promise((resolve) => setTimeout(resolve, 15));
  socket.emit({
    type: "commentary",
    matchId: "demo",
    seq: 9,
    text: "Dot ball",
  });
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(client.getState(), "connected");
  socket.emit({ type: "pong" });
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(client.getState(), "connected");
});

test("the demo delivery watchdog expires despite commentary and pong traffic", async (t) => {
  const { sessions, client } = setup(t, {
    stallMs: 100,
    ballStallMs: 35,
    maxReconnectAttempts: 0,
  });
  await tick();
  const socket = sessions[0];
  socket.onopen();
  await new Promise((resolve) => setTimeout(resolve, 10));
  socket.emit({ type: "commentary", matchId: "demo", seq: 9, text: "Dot" });
  await new Promise((resolve) => setTimeout(resolve, 10));
  socket.emit({ type: "pong" });
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(client.getState(), "closed");
});
