import test from "node:test";
import assert from "node:assert/strict";

import { audioSecondsFromBase64Pcm16, computeAgentCost, computeTranscriptionCost, createSessionCostTracker } from "../src/session-cost.js";

test("computeAgentCost prices uncached input, cached input, and output separately", () => {
  // gpt-5.5: $5.00 input, $0.50 cached, $30.00 output per 1M tokens
  const cost = computeAgentCost({
    provider: "openai",
    model: "gpt-5.5",
    usage: { input: 10_000, cached: 8_000, output: 1_000, reasoning: 500 },
  });
  // 2k uncached @ $5/M = $0.01
  // 8k cached @ $0.5/M = $0.004
  // 1k output @ $30/M = $0.03. The 0.5k reasoning tokens are part of those
  // 1k output tokens (the SDK reports them inside outputTokens), so they are
  // not billed a second time.
  assert.ok(cost.priced);
  assert.equal(cost.cost.toFixed(6), (0.01 + 0.004 + 0.03).toFixed(6));
});

test("computeAgentCost returns priced=false for unknown OpenAI model", () => {
  const cost = computeAgentCost({
    provider: "openai",
    model: "gpt-zzz-unknown",
    usage: { input: 10_000, cached: 0, output: 1_000, reasoning: 0 },
  });
  assert.equal(cost.priced, false);
  assert.equal(cost.cost, 0);
});

test("computeAgentCost returns priced=false for ollama (local)", () => {
  const cost = computeAgentCost({
    provider: "ollama",
    model: "llama3.2",
    usage: { input: 100_000, cached: 0, output: 1_000, reasoning: 0 },
  });
  assert.equal(cost.priced, false);
  assert.equal(cost.cost, 0);
  assert.equal(cost.reason, "local");
});

test("computeAgentCost returns priced=false for codex (subscription)", () => {
  const cost = computeAgentCost({
    provider: "codex",
    model: "gpt-5.5",
    usage: { input: 100_000, cached: 0, output: 1_000, reasoning: 0 },
  });
  assert.equal(cost.priced, false);
  assert.equal(cost.cost, 0);
  assert.equal(cost.reason, "subscription");
});

test("computeTranscriptionCost prices per minute for OpenAI models", () => {
  // gpt-4o-transcribe: $0.006 / minute
  const cost = computeTranscriptionCost({
    provider: "openai",
    model: "gpt-4o-transcribe",
    seconds: 120,
  });
  assert.ok(cost.priced);
  assert.equal(cost.cost.toFixed(6), (0.006 * 2).toFixed(6));
});

test("computeTranscriptionCost returns priced=false for moonshine (local)", () => {
  const cost = computeTranscriptionCost({
    provider: "moonshine",
    model: "small",
    seconds: 600,
  });
  assert.equal(cost.priced, false);
  assert.equal(cost.cost, 0);
  assert.equal(cost.reason, "local");
});

test("createSessionCostTracker accumulates agent usage across turns", () => {
  const tracker = createSessionCostTracker();
  tracker.recordAgentUsage({
    provider: "openai",
    model: "gpt-5.5",
    usage: { input: 5_000, cached: 4_000, output: 100, reasoning: 0 },
  });
  tracker.recordAgentUsage({
    provider: "openai",
    model: "gpt-5.5",
    usage: { input: 6_000, cached: 5_500, output: 50, reasoning: 0 },
  });
  const summary = tracker.getSummary();
  assert.equal(summary.agent.tokens.input, 11_000);
  assert.equal(summary.agent.tokens.cached, 9_500);
  assert.equal(summary.agent.tokens.output, 150);
  assert.ok(summary.agent.priced);
  // 1500 uncached @ $5/M + 9500 cached @ $0.5/M + 150 output @ $30/M
  const expected = (1500 * 5 + 9500 * 0.5) / 1_000_000 + 150 * 30 / 1_000_000;
  assert.equal(summary.agent.cost.toFixed(6), expected.toFixed(6));
});

test("createSessionCostTracker adds up PCM16 24kHz audio seconds", () => {
  const tracker = createSessionCostTracker();
  // 24000 samples * 2 bytes = 48000 bytes of PCM = 1 second
  const oneSecond = audioSecondsFromBase64Pcm16(Buffer.alloc(48000).toString("base64"));
  tracker.recordTranscriptionAudio({
    provider: "openai",
    model: "gpt-4o-transcribe",
    seconds: oneSecond,
  });
  tracker.recordTranscriptionAudio({
    provider: "openai",
    model: "gpt-4o-transcribe",
    seconds: oneSecond,
  });
  const summary = tracker.getSummary();
  assert.equal(Math.round(summary.transcription.seconds), 2);
  assert.ok(summary.transcription.priced);
  assert.equal(summary.transcription.cost.toFixed(6), (0.006 * 2 / 60).toFixed(6));
});

test("createSessionCostTracker.reset clears agent and transcription state", () => {
  const tracker = createSessionCostTracker();
  tracker.recordAgentUsage({
    provider: "openai",
    model: "gpt-5.5",
    usage: { input: 5_000, cached: 0, output: 100, reasoning: 0 },
  });
  tracker.recordTranscriptionAudio({
    provider: "openai",
    model: "gpt-4o-transcribe",
    seconds: 1,
  });
  tracker.reset();
  const summary = tracker.getSummary();
  assert.equal(summary.agent.tokens.input, 0);
  assert.equal(summary.agent.tokens.output, 0);
  assert.equal(summary.agent.cost, 0);
  assert.equal(summary.transcription.seconds, 0);
  assert.equal(summary.transcription.cost, 0);
});

test("createSessionCostTracker remembers the last seen model and provider", () => {
  const tracker = createSessionCostTracker();
  tracker.recordAgentUsage({
    provider: "openai",
    model: "gpt-5.4-mini",
    usage: { input: 1_000, cached: 0, output: 10, reasoning: 0 },
  });
  tracker.recordTranscriptionAudio({
    provider: "openai",
    model: "whisper-1",
    seconds: 1,
  });
  const summary = tracker.getSummary();
  assert.equal(summary.agent.provider, "openai");
  assert.equal(summary.agent.model, "gpt-5.4-mini");
  assert.equal(summary.transcription.provider, "openai");
  assert.equal(summary.transcription.model, "whisper-1");
});

test("Deepgram audio is priced per minute, and an unknown Deepgram model is not", () => {
  const priced = computeTranscriptionCost({ provider: "deepgram", model: "nova-3", seconds: 120 });
  assert.equal(priced.priced, true);
  assert.ok(Math.abs(priced.cost - 2 * 0.0077) < 1e-9);

  const unknown = computeTranscriptionCost({ provider: "deepgram", model: "nova-9", seconds: 120 });
  assert.equal(unknown.priced, false);
  assert.equal(unknown.reason, "unknown");
  assert.equal(unknown.cost, 0);
});

test("OpenRouter agent usage is reported unpriced rather than at a guessed rate", () => {
  const result = computeAgentCost({
    provider: "openrouter",
    model: "x-ai/grok-4.20",
    usage: { input: 1000, output: 500 },
  });
  assert.equal(result.priced, false);
  assert.equal(result.reason, "unpriced");
  assert.equal(result.cost, 0);
});

test("computeTranscriptionCost returns priced=false for local models", () => {
  assert.deepEqual(computeTranscriptionCost({ provider: "local", model: "vosk-small-ru-2025-08-16", seconds: 60 }), {
    priced: false,
    cost: 0,
    reason: "local",
  });
});

test("computeAgentCost prices the GPT-6 models offered in the OpenAI menu", () => {
  // OpenAI standard rates per 1M tokens, October 2026:
  // gpt-6-luna $0.10 / $0.01 cached / $0.50 output; gpt-6-sol $2.00 / $0.20 / $10.00;
  // gpt-6.1-sol and gpt-6.2-sol $2.00 / $0.10 / $10.00.
  const usage = { input: 2_000_000, cached: 1_000_000, output: 1_000_000, reasoning: 0 };
  assert.equal(computeAgentCost({ provider: "openai", model: "gpt-6-luna", usage }).cost.toFixed(6), (0.10 + 0.01 + 0.50).toFixed(6));
  assert.equal(computeAgentCost({ provider: "openai", model: "gpt-6-sol", usage }).cost.toFixed(6), (2.00 + 0.20 + 10.00).toFixed(6));
  assert.equal(computeAgentCost({ provider: "openai", model: "gpt-6.1-sol", usage }).cost.toFixed(6), (2.00 + 0.10 + 10.00).toFixed(6));
  assert.equal(computeAgentCost({ provider: "openai", model: "gpt-6.2-sol", usage }).cost.toFixed(6), (2.00 + 0.10 + 10.00).toFixed(6));
});

test("computeTranscriptionCost prices gpt-live-transcribe by the minute", () => {
  // OpenAI list price, October 2026: $0.017 per minute of audio.
  const cost = computeTranscriptionCost({ provider: "openai", model: "gpt-live-transcribe", seconds: 600 });
  assert.equal(cost.cost.toFixed(4), (0.017 * 10).toFixed(4));
});

test("xAI prices come from xAI's docs: Grok per 1M tokens, streaming speech per hour", () => {
  // xAI list prices, October 2026, for prompts under 200k tokens:
  // grok-4.3 $1.25 / $0.20 cached / $2.50 output; grok-4.7 $2.00 / $0.50 / $6.00.
  const usage = { input: 2_000_000, cached: 1_000_000, output: 1_000_000, reasoning: 0 };
  assert.equal(computeAgentCost({ provider: "xai", model: "grok-4.3", usage }).cost.toFixed(6), (1.25 + 0.20 + 2.50).toFixed(6));
  assert.equal(computeAgentCost({ provider: "xai", model: "grok-4.7", usage }).cost.toFixed(6), (2.00 + 0.50 + 6.00).toFixed(6));
  // Streaming speech-to-text: $0.20 per hour of audio.
  const speech = computeTranscriptionCost({ provider: "xai", model: "grok-voice-transcribe-2.0", seconds: 3600 });
  assert.equal(speech.priced, true);
  assert.equal(speech.cost.toFixed(6), (0.20).toFixed(6));
});
