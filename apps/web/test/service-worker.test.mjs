import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(
  new URL("../public/sw.js", import.meta.url),
  "utf8",
);

function harness() {
  const handlers = {};
  const reads = [];
  const notifications = [];
  const self = {
    location: { origin: "https://twelfthman.test" },
    addEventListener(type, handler) {
      handlers[type] = handler;
    },
    registration: {
      showNotification: async (title, options) =>
        notifications.push({ title, options }),
    },
  };
  vm.runInNewContext(source, {
    self,
    URL,
    Response,
    fetch: () => Promise.reject(new Error("offline")),
    caches: {
      match: async (path) => {
        reads.push(path);
        return new Response(path);
      },
    },
  });
  function navigate(path) {
    let result;
    handlers.fetch({
      request: {
        method: "GET",
        mode: "navigate",
        url: self.location.origin + path,
      },
      respondWith(response) {
        result = response;
      },
    });
    return result;
  }
  function push(payload) {
    let result;
    handlers.push({
      data: { json: () => payload },
      waitUntil(value) {
        result = value;
      },
    });
    return result;
  }
  return { navigate, reads, push, notifications };
}

test("an offline match navigation receives the offline scorecard, not the home page", async () => {
  const worker = harness();
  const response = await worker.navigate("/matches/demo");
  assert.equal(await response.text(), "/offline-scorecard.html");
  assert.deepEqual(worker.reads, ["/offline-scorecard.html"]);
});

test("the worker never intercepts an API or websocket request", () => {
  const worker = harness();
  assert.equal(worker.navigate("/api/matches"), undefined);
  assert.equal(worker.navigate("/ws"), undefined);
  assert.deepEqual(worker.reads, []);
});

test("wicket push messages share a validated tag for the same sequence", async () => {
  const worker = harness();
  const wicket = { title: "Wicket!", tag: "wicket-42", url: "/matches/demo" };
  await worker.push(wicket);
  await worker.push(wicket);
  await worker.push({ ...wicket, tag: "arbitrary-tag" });
  assert.equal(worker.notifications[0].options.tag, "wicket-42");
  assert.equal(worker.notifications[1].options.tag, "wicket-42");
  assert.equal(worker.notifications[2].options.tag, undefined);
});
