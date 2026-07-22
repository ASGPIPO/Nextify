import assert from "node:assert/strict";
import test from "node:test";

import {
  buildTransform,
  clampScale,
  MAX_SCALE,
  MIN_SCALE,
  nextIndex,
  pinchDistance,
  swipeDecision,
  toggleZoom,
  DOUBLE_TAP_SCALE,
  // @ts-expect-error - node test runner requires .ts extension for ESM, but tsc complains without allowImportingTsExtensions
} from "../lib/image-viewer.ts";

test("clampScale: remains unchanged within range", () => {
  assert.equal(clampScale(2), 2);
});

test("clampScale: clamps to min if below", () => {
  assert.equal(clampScale(0.5), MIN_SCALE);
  assert.equal(clampScale(-3), MIN_SCALE);
});

test("clampScale: clamps to max if above", () => {
  assert.equal(clampScale(10), MAX_SCALE);
});

test("clampScale: clamps to min if not finite", () => {
  assert.equal(clampScale(Number.NaN), MIN_SCALE);
  assert.equal(clampScale(Number.POSITIVE_INFINITY), MIN_SCALE);
});

test("pinchDistance: 3-4-5 right triangle", () => {
  assert.equal(pinchDistance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});

test("pinchDistance: 0 for identical points", () => {
  assert.equal(pinchDistance({ x: 5, y: 5 }, { x: 5, y: 5 }), 0);
});

test("swipeDecision: close on swipe down", () => {
  assert.equal(swipeDecision(0, 50), "close");
});

test("swipeDecision: close on diagonal with vertical dominance", () => {
  assert.equal(swipeDecision(50, 60), "close");
});

test("swipeDecision: prev on swipe right (dx>0)", () => {
  assert.equal(swipeDecision(50, 0), "prev");
});

test("swipeDecision: next on swipe left (dx<0)", () => {
  assert.equal(swipeDecision(-50, 0), "next");
});

test("swipeDecision: swipe dominates over close (dx>|dy|)", () => {
  assert.equal(swipeDecision(60, 50), "prev"); // dx>0 right -> prev
  assert.equal(swipeDecision(-60, 50), "next"); // dx<0 left -> next
});

test("swipeDecision: null (bounce) if below threshold", () => {
  assert.equal(swipeDecision(30, 0), null);
  assert.equal(swipeDecision(0, 30), null);
});

test("buildTransform: concatenates translate3d + scale", () => {
  assert.equal(
    buildTransform({ x: 0, y: 0, scale: 1 }),
    "translate3d(0px, 0px, 0) scale(1)",
  );
  assert.equal(
    buildTransform({ x: 10, y: -5, scale: 2.5 }),
    "translate3d(10px, -5px, 0) scale(2.5)",
  );
});

test("toggleZoom: unzoomed -> 2.5", () => {
  assert.equal(toggleZoom(1), DOUBLE_TAP_SCALE);
});

test("toggleZoom: zoomed -> 1", () => {
  assert.equal(toggleZoom(2.5), 1);
  assert.equal(toggleZoom(1.5), 1);
});

test("toggleZoom: custom zoom factor", () => {
  assert.equal(toggleZoom(1, 3), 3);
});

test("nextIndex: increments and loops forward", () => {
  assert.equal(nextIndex(0, 5, 1), 1);
  assert.equal(nextIndex(4, 5, 1), 0);
});

test("nextIndex: decrements and loops backward", () => {
  assert.equal(nextIndex(0, 5, -1), 4);
});

test("nextIndex: always 0 for single/empty list", () => {
  assert.equal(nextIndex(0, 1, 1), 0);
  assert.equal(nextIndex(0, 0, 1), 0);
});
