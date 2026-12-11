import { describe, expect, it } from "vitest";
import {
  nudgeValue,
  pickNeighbour,
  stepIndex,
  type Box,
} from "../../apps/web/src/core/focus-geometry";

const box = (left: number, top: number, width = 100, height = 40): Box => ({
  left,
  top,
  width,
  height,
});

// A 2x2 grid of cards and a wide button under it.
const GRID = [box(0, 0), box(120, 0), box(0, 60), box(120, 60), box(0, 140, 220)];

describe("pickNeighbour", () => {
  it("moves right and left along a row", () => {
    expect(pickNeighbour(GRID, 0, "right")).toBe(1);
    expect(pickNeighbour(GRID, 1, "left")).toBe(0);
    expect(pickNeighbour(GRID, 2, "right")).toBe(3);
  });

  it("moves down and up a column, preferring the one straight below", () => {
    expect(pickNeighbour(GRID, 0, "down")).toBe(2);
    expect(pickNeighbour(GRID, 1, "down")).toBe(3);
    expect(pickNeighbour(GRID, 3, "up")).toBe(1);
  });

  it("goes to the wide button from either card above it", () => {
    expect(pickNeighbour(GRID, 2, "down")).toBe(4);
    expect(pickNeighbour(GRID, 3, "down")).toBe(4);
  });

  it("returns -1 at an edge and for a bad index", () => {
    expect(pickNeighbour(GRID, 0, "left")).toBe(-1);
    expect(pickNeighbour(GRID, 0, "up")).toBe(-1);
    expect(pickNeighbour(GRID, 4, "down")).toBe(-1);
    expect(pickNeighbour(GRID, 9, "down")).toBe(-1);
    expect(pickNeighbour([], 0, "down")).toBe(-1);
  });

  it("does not count a control level with the current one as above or below", () => {
    expect(pickNeighbour([box(0, 0), box(120, 3)], 0, "down")).toBe(-1);
  });

  it("does not call a wide field below a button left or right of it", () => {
    // The preset buttons and the name field under them (Options): the field's centre is left of the
    // last button's, but it lies below it, so Left from that button goes to its neighbour.
    const boxes = [box(469, 353, 84, 37), box(565, 353, 87, 37), box(259, 401, 622, 38)];
    expect(pickNeighbour(boxes, 1, "left")).toBe(0);
    expect(pickNeighbour(boxes, 0, "right")).toBe(1);
    expect(pickNeighbour(boxes, 1, "down")).toBe(2);
  });

  it("treats a wide control directly below a narrow one as directly below", () => {
    // A "+" button, a wide toggle under it, and the next "+" button two rows down (the versus setup).
    const rows = [box(894, 604, 32, 32), box(891, 644, 120, 32), box(894, 683, 32, 32)];
    expect(pickNeighbour(rows, 0, "down")).toBe(1);
    expect(pickNeighbour(rows, 2, "up")).toBe(1);
    expect(pickNeighbour(rows, 1, "down")).toBe(2);
  });

  it("breaks a tie between overlapping candidates by the closer centre", () => {
    const boxes = [box(0, 0, 160), box(120, 60), box(0, 60)];
    expect(pickNeighbour(boxes, 0, "down")).toBe(2);
  });

  it("prefers a near control a little off-axis to a far one exactly in line", () => {
    const boxes = [box(0, 0), box(40, 50), box(0, 400)];
    expect(pickNeighbour(boxes, 0, "down")).toBe(1);
  });
});

describe("stepIndex", () => {
  it("steps forward for down and right, back for up and left, wrapping", () => {
    expect(stepIndex(4, 1, "down")).toBe(2);
    expect(stepIndex(4, 1, "right")).toBe(2);
    expect(stepIndex(4, 1, "up")).toBe(0);
    expect(stepIndex(4, 0, "left")).toBe(3);
    expect(stepIndex(4, 3, "down")).toBe(0);
  });

  it("starts at the first or last control when nothing is focused", () => {
    expect(stepIndex(4, -1, "down")).toBe(0);
    expect(stepIndex(4, -1, "up")).toBe(3);
    expect(stepIndex(0, -1, "down")).toBe(-1);
  });
});

describe("nudgeValue", () => {
  it("moves one step and stays inside the range", () => {
    expect(nudgeValue(50, "right", 0, 100, 5)).toBe(55);
    expect(nudgeValue(50, "left", 0, 100, 5)).toBe(45);
    expect(nudgeValue(100, "right", 0, 100, 5)).toBe(100);
    expect(nudgeValue(0, "left", 0, 100, 5)).toBe(0);
  });

  it("moves ten steps with the big flag", () => {
    expect(nudgeValue(20, "right", 0, 100, 5, true)).toBe(70);
    expect(nudgeValue(20, "left", 0, 100, 5, true)).toBe(0);
  });

  it("keeps the value on the step grid and copes with decimal steps and a zero step", () => {
    expect(nudgeValue(52, "right", 0, 100, 5)).toBe(55);
    expect(nudgeValue(0.1, "right", 0, 1, 0.1)).toBe(0.2);
    expect(nudgeValue(3, "right", 0, 10, 0)).toBe(4);
  });
});
