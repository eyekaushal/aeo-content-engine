// Tests for the AI router's decisions (server/llm.js). No AI call is made here:
// these only check how a failure message is read and how long a model is told to rest.

import test from "node:test";
import assert from "node:assert/strict";
import { retryDelayMs, judgeFailure } from "../server/llm.js";

// Builds an error like the ones callModel throws.
function failure(status, message, name = "Error") {
  const err = new Error(message);
  err.status = status;
  err.name = name;
  return err;
}

const DAILY =
  "You exceeded your current quota. * Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, " +
  "model: gemini-3-flash, description: Generate content requests per day limit exceeded on Free Tier. " +
  "Please retry in 22h2m5.624270423s.";

test("retryDelayMs reads hours, minutes and seconds from Google's message", () => {
  assert.equal(retryDelayMs("Please retry in 22h2m5.624270423s."), 79325625);
  assert.equal(retryDelayMs("Please retry in 41.3s."), 41300);
  assert.equal(retryDelayMs("Please retry in 3m12s."), 192000);
  assert.equal(retryDelayMs("Please retry in 250ms."), null); // no unit we understand → not guessed
  assert.equal(retryDelayMs("The model is overloaded."), null);
});

test("a used-up daily limit rests the model for as long as Google says", () => {
  const { restMs, why } = judgeFailure(failure(429, DAILY));
  assert.ok(restMs > 22 * 3600 * 1000);
  assert.match(why, /daily limit/);
});

test("a per-minute limit rests the model only for the short time Google says", () => {
  const { restMs, why } = judgeFailure(failure(429, "Quota exceeded: requests per minute. Please retry in 12.5s."));
  assert.equal(restMs, 13500);
  assert.match(why, /per-minute/);
});

test("a limit with no wait time given rests the model for a minute", () => {
  assert.equal(judgeFailure(failure(429, "Resource exhausted.")).restMs, 61000);
});

test("a busy model rests a few seconds; a slow one rests longer", () => {
  const busy = judgeFailure(failure(503, "This model is currently experiencing high demand."));
  const slow = judgeFailure(failure(undefined, "The operation timed out", "TimeoutError"));
  assert.ok(busy.restMs > 0 && busy.restMs < slow.restMs);
});

test("a refused server address does not rest the model", () => {
  assert.equal(judgeFailure(failure(400, "User location is not supported for the API use.")).restMs, 0);
});

test("a model that no longer exists rests for a long time", () => {
  assert.ok(judgeFailure(failure(404, "This model is no longer available.")).restMs >= 3600 * 1000);
});
