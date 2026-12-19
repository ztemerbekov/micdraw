// @ts-nocheck - scripted model results stand in for a real model.
import assert from "node:assert/strict";
import { test } from "node:test";

import { generateText } from "ai";
import { MockLanguageModelV3 } from "ai/test";

import { runWhiteboardAgent } from "../src/server.js";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

function applyStep(operations) {
  return {
    content: [{ type: "tool-call", toolCallId: "call-1", toolName: "whiteboard_apply", input: JSON.stringify({ operations }) }],
    finishReason: { unified: "tool-calls", raw: "tool_calls" },
    usage,
    warnings: [],
  };
}

const doneStep = {
  content: [{ type: "text", text: "DONE" }],
  finishReason: { unified: "stop", raw: "stop" },
  usage,
  warnings: [],
};

// Runs one agent turn against a scripted model and reports how many model
// requests it made.
async function runTurn(steps) {
  const model = new MockLanguageModelV3({ doGenerate: steps });
  const state = { elements: [], agentHistory: [] };
  await runWhiteboardAgent({
    transcript: "Add a box",
    state,
    wss: { clients: new Set() },
    options: {},
    generateTextFn: (callOptions) => generateText({ ...callOptions, model }),
  });
  return { requests: model.doGenerateCalls.length, state };
}

const box = { type: "rectangle", id: "box", x: 0, y: 0, width: 200, height: 80 };

test("a turn ends right after an edit that lands without warnings", async () => {
  const { requests, state } = await runTurn([applyStep([{ type: "insert_after", line: 0, element: box }]), doneStep]);
  assert.equal(requests, 1);
  assert.deepEqual(state.elements, [box]);
});

test("a turn whose edit comes back with a warning gets another step", async () => {
  // Standalone text on top of a shape is a warning only the agent can fix.
  const loose = { type: "text", id: "loose", x: 10, y: 10, text: "Box", fontSize: 18 };
  const { requests } = await runTurn([
    applyStep([
      { type: "insert_after", line: 0, element: box },
      { type: "insert_after", line: 1, element: loose },
    ]),
    doneStep,
  ]);
  assert.equal(requests, 2);
});

test("a turn whose edit fails gets another step", async () => {
  const { requests } = await runTurn([applyStep([{ type: "replace", line: 5, element: box }]), doneStep]);
  assert.equal(requests, 2);
});

test("a turn's usage and cost count every step, not just the last", async () => {
  const { createSessionCostTracker } = await import("../src/session-cost.js");
  const stepUsage = (input, output, reasoning) => ({
    inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: output, text: output - reasoning, reasoning },
  });
  const loose = { type: "text", id: "loose", x: 10, y: 10, text: "Box", fontSize: 18 };
  const model = new MockLanguageModelV3({
    doGenerate: [
      // An edit that comes back with a warning, then the closing step.
      { ...applyStep([{ type: "insert_after", line: 0, element: box }, { type: "insert_after", line: 1, element: loose }]), usage: stepUsage(1000, 400, 100) },
      { ...doneStep, usage: stepUsage(1200, 5, 0) },
    ],
  });
  const state = { elements: [], agentHistory: [], cost: createSessionCostTracker() };
  await runWhiteboardAgent({
    transcript: "Add a box",
    state,
    wss: { clients: new Set() },
    options: {},
    generateTextFn: (callOptions) => generateText({ ...callOptions, model }),
  });
  const { tokens } = state.cost.getSummary().agent;
  assert.deepEqual(tokens, { input: 2200, cached: 0, output: 405, reasoning: 100 });
});

test("a Codex turn, which streams, also counts the usage of every step", async () => {
  const { createSessionCostTracker } = await import("../src/session-cost.js");
  const { simulateReadableStream, streamText } = await import("ai");
  const stepUsage = (input, cacheRead, output, reasoning) => ({
    inputTokens: { total: input, noCache: input - cacheRead, cacheRead, cacheWrite: 0 },
    outputTokens: { total: output, text: output - reasoning, reasoning },
  });
  const streamOf = (chunks) => ({ stream: simulateReadableStream({ chunks }) });
  const loose = { type: "text", id: "loose", x: 10, y: 10, text: "Box", fontSize: 18 };
  const operations = [{ type: "insert_after", line: 0, element: box }, { type: "insert_after", line: 1, element: loose }];
  const model = new MockLanguageModelV3({
    doStream: [
      // An edit that comes back with a warning, then the closing step.
      streamOf([
        { type: "tool-call", toolCallId: "call-1", toolName: "whiteboard_apply", input: JSON.stringify({ operations }) },
        { type: "finish", finishReason: { unified: "tool-calls", raw: "tool_calls" }, usage: stepUsage(1000, 800, 400, 100) },
      ]),
      streamOf([
        { type: "text-start", id: "t" },
        { type: "text-delta", id: "t", delta: "DONE" },
        { type: "text-end", id: "t" },
        { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage: stepUsage(1200, 900, 5, 0) },
      ]),
    ],
  });
  const state = { elements: [], agentHistory: [], cost: createSessionCostTracker() };
  await runWhiteboardAgent({
    transcript: "Add a box",
    state,
    wss: { clients: new Set() },
    options: { agentProvider: { provider: "codex", model: "gpt-6.1-sol", apiKey: "k", baseURL: "https://example.test", reasoningEffort: "low" } },
    streamTextFn: (callOptions) => streamText({ ...callOptions, model }),
  });
  assert.equal(model.doStreamCalls.length, 2);
  assert.deepEqual(state.cost.getSummary().agent.tokens, { input: 2200, cached: 1700, output: 405, reasoning: 100 });
});
