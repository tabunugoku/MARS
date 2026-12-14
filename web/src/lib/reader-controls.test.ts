import assert from "node:assert/strict";
import test from "node:test";
import { resolveTapAction, resolveVolumeKey } from "./reader-controls.ts";

test("mobile default tapTurn='right' advances on right 30%, goes back on left 30%, toggles menu in center 40% regardless of RTL", () => {
  assert.equal(resolveTapAction({ t: 0.85, axis: "x", forward: -1, isMobile: true, tapTurn: "right" }), 1);
  assert.equal(resolveTapAction({ t: 0.15, axis: "x", forward: -1, isMobile: true, tapTurn: "right" }), -1);
  assert.equal(resolveTapAction({ t: 0.5, axis: "x", forward: -1, isMobile: true, tapTurn: "right" }), "chrome");
  assert.equal(resolveTapAction({ t: 0.3, axis: "x", forward: -1, isMobile: true, tapTurn: "right" }), -1);
  assert.equal(resolveTapAction({ t: 0.7, axis: "x", forward: -1, isMobile: true, tapTurn: "right" }), 1);
});

test("mobile tapTurn='left' reverses horizontal tap direction", () => {
  assert.equal(resolveTapAction({ t: 0.15, axis: "x", forward: 1, isMobile: true, tapTurn: "left" }), 1);
  assert.equal(resolveTapAction({ t: 0.85, axis: "x", forward: 1, isMobile: true, tapTurn: "left" }), -1);
  assert.equal(resolveTapAction({ t: 0.5, axis: "x", forward: 1, isMobile: true, tapTurn: "left" }), "chrome");
});

test("mobile vertical paged mode also honors left/right tapTurn setting", () => {
  assert.equal(resolveTapAction({ t: 0.85, axis: "y", forward: 1, isMobile: true, tapTurn: "right" }), 1);
  assert.equal(resolveTapAction({ t: 0.15, axis: "y", forward: 1, isMobile: true, tapTurn: "right" }), -1);
  assert.equal(resolveTapAction({ t: 0.15, axis: "y", forward: 1, isMobile: true, tapTurn: "left" }), 1);
  assert.equal(resolveTapAction({ t: 0.85, axis: "y", forward: 1, isMobile: true, tapTurn: "left" }), -1);
  assert.equal(resolveTapAction({ t: 0.5, axis: "y", forward: 1, isMobile: true, tapTurn: "left" }), "chrome");
});

test("mobile tapTurn='off' disables tap page turning everywhere", () => {
  assert.equal(resolveTapAction({ t: 0.1, axis: "x", forward: -1, isMobile: true, tapTurn: "off" }), "chrome");
  assert.equal(resolveTapAction({ t: 0.9, axis: "x", forward: -1, isMobile: true, tapTurn: "off" }), "chrome");
  assert.equal(resolveTapAction({ t: 0.1, axis: "y", forward: 1, isMobile: true, tapTurn: "off" }), "chrome");
});

test("desktop tap zones continue to follow reading direction", () => {
  assert.equal(resolveTapAction({ t: 0.15, axis: "x", forward: -1, isMobile: false, tapTurn: "right" }), 1);
  assert.equal(resolveTapAction({ t: 0.85, axis: "x", forward: -1, isMobile: false, tapTurn: "right" }), -1);
  assert.equal(resolveTapAction({ t: 0.85, axis: "x", forward: 1, isMobile: false, tapTurn: "left" }), 1);
});

test("volume keys respect mobile flag and volumeTurn setting", () => {
  assert.equal(resolveVolumeKey("AudioVolumeDown", true, "off"), 0);
  assert.equal(resolveVolumeKey("AudioVolumeDown", false, "down"), 0);
  assert.equal(resolveVolumeKey("AudioVolumeDown", true, "down"), 1);
  assert.equal(resolveVolumeKey("AudioVolumeUp", true, "down"), -1);
  assert.equal(resolveVolumeKey("VolumeDown", true, "down"), 1);
  assert.equal(resolveVolumeKey("VolumeUp", true, "up"), 1);
  assert.equal(resolveVolumeKey("AudioVolumeDown", true, "up"), -1);
  assert.equal(resolveVolumeKey("ArrowRight", true, "down"), 0);
});
