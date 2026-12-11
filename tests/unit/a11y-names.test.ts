import { describe, expect, it } from "vitest";
import {
  cleanLabel,
  cycleName,
  groupResetName,
  resultAnnouncement,
  shouldReturnFocus,
  stepperName,
  type FocusReturnFacts,
} from "../../apps/web/src/core/a11y-names";

describe("cleanLabel", () => {
  it("collapses whitespace and line breaks from the markup", () => {
    expect(cleanLabel("  GHOST \n   PIECE ")).toBe("GHOST PIECE");
  });

  it("drops one trailing colon", () => {
    expect(cleanLabel("SERVER:")).toBe("SERVER");
  });

  it("returns an empty string for nothing usable", () => {
    expect(cleanLabel(undefined)).toBe("");
    expect(cleanLabel(null)).toBe("");
    expect(cleanLabel(" \n ")).toBe("");
  });

  it("cuts a long hint at a word boundary", () => {
    const long = "SHOW THE ON-SCREEN TOUCH BUTTONS WHILE PLAYING IN SINGLE PLAYER MODE ONLY HERE";
    const out = cleanLabel(long);
    expect(out.length).toBeLessThanOrEqual(60);
    expect(long.startsWith(out)).toBe(true);
    expect(out.endsWith(" ")).toBe(false);
  });
});

describe("stepperName", () => {
  it("names the three small buttons of a row", () => {
    expect(stepperName("DAS", "decrease")).toBe("Decrease DAS");
    expect(stepperName("DAS", "increase")).toBe("Increase DAS");
    expect(stepperName("DAS", "reset")).toBe("Reset DAS");
  });

  it("falls back to the bare verb with no label", () => {
    expect(stepperName("", "reset")).toBe("Reset");
  });
});

describe("cycleName", () => {
  it("joins the label and the shown value", () => {
    expect(cycleName("BACKGROUND", "  STARS ")).toBe("BACKGROUND: STARS");
  });

  it("uses whichever part exists", () => {
    expect(cycleName("BACKGROUND", "")).toBe("BACKGROUND");
    expect(cycleName("", "STARS")).toBe("STARS");
  });
});

describe("groupResetName", () => {
  it("names a group's reset button", () => {
    expect(groupResetName("Handling")).toBe("Reset Handling");
    expect(groupResetName("")).toBe("Reset");
  });
});

describe("shouldReturnFocus", () => {
  const all: FocusReturnFacts = {
    hadOpener: true,
    openerConnected: true,
    openerReachable: true,
    openerInMenu: true,
    focusLost: true,
  };

  it("returns the focus when every condition holds", () => {
    expect(shouldReturnFocus(all)).toBe(true);
  });

  it.each(Object.keys(all) as (keyof FocusReturnFacts)[])("does not when %s is false", (key) => {
    expect(shouldReturnFocus({ ...all, [key]: false })).toBe(false);
  });
});

describe("resultAnnouncement", () => {
  it("reads the title, then each filled piece as label and value", () => {
    expect(
      resultAnnouncement("GAME OVER", [
        { label: "Score", value: "12,400" },
        { label: "LINES", value: "31" },
      ]),
    ).toBe("GAME OVER. Score 12,400. LINES 31");
  });

  it("skips empty pieces and keeps a piece without a label", () => {
    expect(
      resultAnnouncement("GAME OVER", [
        { label: "Score", value: "  " },
        { label: "", value: "NEW BEST" },
      ]),
    ).toBe("GAME OVER. NEW BEST");
  });

  it("reads at most `limit` pieces", () => {
    const parts = ["a", "b", "c", "d", "e"].map((value) => ({ label: "", value }));
    expect(resultAnnouncement("DONE", parts, 2)).toBe("DONE. a. b");
  });

  it("works with no title", () => {
    expect(resultAnnouncement("", [{ label: "Score", value: "5" }])).toBe("Score 5");
  });
});
