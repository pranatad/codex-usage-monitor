import test from "node:test";
import assert from "node:assert/strict";
import { emptyFileState, estimateRequestCost, parseEventLine } from "../lib/usage-store.mjs";

test("parses session metadata, model and last token usage without prompt content", () => {
  const state = emptyFileState("/tmp/rollout-test.jsonl");
  parseEventLine(state, JSON.stringify({
    timestamp: "2026-07-17T01:00:00Z",
    type: "session_meta",
    payload: { id: "session-1", cwd: "/workspace/project", source: "cli", originator: "codex-tui" },
  }));
  parseEventLine(state, JSON.stringify({ type: "turn_context", payload: { model: "gpt-5.6-sol" } }));
  parseEventLine(state, JSON.stringify({
    timestamp: "2026-07-17T01:01:00Z",
    type: "event_msg",
    payload: {
      type: "token_count",
      info: {
        total_token_usage: { input_tokens: 1000, cached_input_tokens: 700, output_tokens: 50, total_tokens: 1050 },
        last_token_usage: { input_tokens: 1000, cached_input_tokens: 700, output_tokens: 50, reasoning_output_tokens: 20, total_tokens: 1050 },
      },
      rate_limits: { primary: { used_percent: 20, window_minutes: 10080 } },
    },
  }));

  assert.equal(state.session.project, "project");
  assert.equal(state.requests.length, 1);
  assert.equal(state.requests[0].model, "gpt-5.6-sol");
  assert.equal(state.requests[0].cached_input_tokens, 700);
  assert.equal(state.rateLimit.primary.used_percent, 20);
});

test("ignores conversation content events", () => {
  const state = emptyFileState("/tmp/rollout-private.jsonl");
  parseEventLine(state, JSON.stringify({
    timestamp: "2026-07-17T01:00:00Z",
    type: "response_item",
    payload: {
      type: "message",
      role: "user",
      content: [{ type: "input_text", text: "synthetic-private-prompt" }],
    },
  }));
  parseEventLine(state, JSON.stringify({
    timestamp: "2026-07-17T01:00:01Z",
    type: "event_msg",
    payload: {
      type: "agent_message",
      message: "synthetic-private-response",
    },
  }));

  assert.doesNotMatch(JSON.stringify(state), /synthetic-private/);
  assert.equal(state.requests.length, 0);
});

test("calculates API-equivalent cost with cached input", () => {
  const pricing = { models: { model: { input: 5, cached_input: 0.5, output: 30 } } };
  const cost = estimateRequestCost({
    model: "model",
    input_tokens: 1_000_000,
    cached_input_tokens: 800_000,
    output_tokens: 10_000,
  }, pricing);
  assert.equal(cost, 1.7);
});

test("does not invent a cost for an unknown model", () => {
  assert.equal(estimateRequestCost({ model: "unknown", input_tokens: 10 }, { models: {} }), null);
});
