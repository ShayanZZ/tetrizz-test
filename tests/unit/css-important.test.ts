import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = new URL("../../apps/web/src/styles/", import.meta.url);

// A ratchet: prefer a more specific selector over !important. Lower a number when you
// remove one; raise it only for a rule that must beat an inline style set by script.
const allowed: Record<string, number> = {
  "06-playfield.css": 3,
  "10-overlays.css": 16,
  "11-main-menu.css": 3,
  "12-menu-screens.css": 1,
  "15-mode-screens.css": 3,
  "16-settings-controls.css": 3,
  "19-multiplayer-hud.css": 3,
  "20-responsive-versus.css": 121,
  "22-responsive-online.css": 44,
  "23-replay.css": 37,
  "24-install-popup.css": 2,
  "25-board-library.css": 19,
  "30-rtl.css": 1,
  "34-angle-cut.css": 1,
};

describe("!important budget", () => {
  it("matches the recorded count in every stylesheet", () => {
    const found: Record<string, number> = {};
    for (const file of readdirSync(styles).filter((name) => name.endsWith(".css"))) {
      const count = readFileSync(new URL(file, styles), "utf8").split("!important").length - 1;
      if (count) found[file] = count;
    }
    expect(found).toEqual(allowed);
  });
});
