import assert from "node:assert/strict";
import { test } from "node:test";

// The other sherpa tests fake the recognizer. This one loads the real native
// addon, so CI fails on a system where a sherpa-onnx-node release does not load.
test("the sherpa-onnx native addon loads on this system", async () => {
  const { default: sherpaOnnx } = await import("sherpa-onnx-node");
  assert.equal(typeof sherpaOnnx.OnlineRecognizer, "function");
});
