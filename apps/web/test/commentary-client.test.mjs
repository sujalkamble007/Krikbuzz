import test from "node:test";
import assert from "node:assert/strict";
import { mergeCommentary } from "../src/lib/commentary-client.ts";

const fallback = {
  seq: 12,
  ballId: "b",
  text: "One run",
  createdAt: "2026-12-23T00:00:00Z",
  source: "fallback",
};
const ai = {
  ...fallback,
  text: "A single to move the score along",
  source: "ai",
};

test("a commentary upgrade replaces fallback even after the ball cursor advances", () => {
  const result = mergeCommentary({ 12: fallback }, { 12: ai });
  assert.equal(result[12], ai);
  assert.equal(mergeCommentary(result, { 12: fallback })[12], ai);
});
