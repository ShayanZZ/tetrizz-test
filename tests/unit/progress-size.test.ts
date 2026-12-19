import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("the handoff file between chats", () => {
  it("stays short enough to read whole at the start of a chat", () => {
    const bytes = Buffer.byteLength(read("docs/PROGRESS.md"));
    expect(
      bytes,
      "docs/PROGRESS.md is over 60 KB: move the sections older than the previous phase into docs/archive/ (word for word) and shorten the Status block",
    ).toBeLessThan(60 * 1024);
  });

  it("has every archive file listed in the archive's README", () => {
    const index = read("docs/archive/README.md");
    const files = readdirSync(new URL("../../docs/archive/", import.meta.url)).filter(
      (f) => f.startsWith("PROGRESS-") && f.endsWith(".md"),
    );
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((f) => !index.includes(`](${f})`))).toEqual([]);
  });

  it("keeps a phase in one place only: a section is either live or archived", () => {
    const heading = /^## (Phase [^\n]+)$/gm;
    const where = new Map<string, string>();
    const dupes: string[] = [];
    const files = [
      "docs/PROGRESS.md",
      ...readdirSync(new URL("../../docs/archive/", import.meta.url))
        .filter((f) => f.startsWith("PROGRESS-phase"))
        .map((f) => `docs/archive/${f}`),
    ];
    for (const f of files)
      for (const m of read(f).matchAll(heading)) {
        const title = m[1]!;
        // "Phase 9a - plan and survey" and "Phase 9a - offline-complete..." are two sections of one phase, with different titles
        if (where.has(title)) dupes.push(`${title}: ${where.get(title)} and ${f}`);
        where.set(title, f);
      }
    expect(dupes).toEqual([]);
    expect(where.size).toBeGreaterThan(60);
  });
});
