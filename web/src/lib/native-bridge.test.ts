import { test } from "node:test";
import assert from "node:assert/strict";
import { isNativeApp, openNativeServerSettings, setNativeReaderState } from "./native-bridge.ts";

test("isNativeApp requires a postMessage function on window.MarsNative", () => {
  const g = globalThis as unknown as { window?: { MarsNative?: unknown } };
  const prev = g.window;
  try {
    g.window = {};
    assert.equal(isNativeApp(), false);

    g.window = { MarsNative: {} };
    assert.equal(isNativeApp(), false);

    const sent: string[] = [];
    g.window = { MarsNative: { postMessage: (msg: string) => sent.push(msg) } };
    assert.equal(isNativeApp(), true);

    setNativeReaderState(true, true);
    openNativeServerSettings();
    assert.deepEqual(
      sent.map((s) => JSON.parse(s)),
      [
        { type: "readerState", reading: true, interceptVolume: true },
        { type: "openServerSettings" },
      ],
    );
  } finally {
    if (prev === undefined) delete g.window;
    else g.window = prev;
  }
});
