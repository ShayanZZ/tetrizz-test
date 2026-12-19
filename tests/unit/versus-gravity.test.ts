import { describe, expect, it } from "vitest";
import { versusGravityG, versusGravityMs } from "../../packages/core/src/levels";

const rules = { grav: 0.02, gravInc: 0.0025, gravMargin: 60000 };

describe("versus gravity over match time", () => {
  it("stays flat when the gravity increase is 0", () => {
    const flat = { ...rules, gravInc: 0 };
    expect(versusGravityG(flat, 30000)).toBeCloseTo(0.02, 10);
    expect(versusGravityG(flat, 600000)).toBeCloseTo(0.02, 10);
    expect(versusGravityMs(flat, 600000, 20)).toBeCloseTo(versusGravityMs(flat, 0, 20), 6);
  });

  it("starts rising only after the gravity margin, by the gravity increase per second", () => {
    expect(versusGravityG(rules, 60000)).toBeCloseTo(0.02, 10);
    expect(versusGravityG(rules, 100000)).toBeCloseTo(0.02 + 0.0025 * 40, 10);
  });

  it("converts G to milliseconds per row and holds gravity at the given maximum", () => {
    expect(versusGravityMs({ ...rules, grav: 1 }, 0, 20)).toBeCloseTo(1000 / 60, 6);
    expect(versusGravityMs({ ...rules, grav: 20 }, 0, 20)).toBeCloseTo(1000 / 1200, 6);
    expect(versusGravityMs({ ...rules, grav: 50 }, 0, 20)).toBeCloseTo(1000 / 1200, 6);
  });
});
