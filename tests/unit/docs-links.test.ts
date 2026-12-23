/**
 * The documents a newcomer reads first (README, the community files in .github, the guides in docs/ and the
 * deploy README) point at each other and at files in the repository. A moved or renamed file breaks those links
 * without any build failing, so this reads every relative Markdown link and checks that its target exists, and that
 * every `npm run <script>` the contributor guide names is a script of the root package.json.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..");
const read = (path: string): string => readFileSync(join(root, path), "utf8");

/** The guides themselves; docs/PLAN.md, docs/PROGRESS.md and docs/archive/ are working notes, not entry points. */
const documents = [
  "README.md",
  "deploy/README.md",
  ...readdirSync(join(root, ".github"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => `.github/${name}`),
  ...readdirSync(join(root, "docs"))
    .filter((name) => name.endsWith(".md") && name !== "PLAN.md" && name !== "PROGRESS.md")
    .map((name) => `docs/${name}`),
];

/** The relative targets of the inline links `[text](target)`, without fragments and without code fences. */
const relativeLinks = (markdown: string): string[] => {
  const withoutFences = markdown.replace(/^```[\s\S]*?^```/gm, "");
  return [...withoutFences.matchAll(/\]\(([^)\s]+)\)/g)]
    .map((match) => match[1]!.split("#")[0]!)
    .filter((target) => target !== "" && !/^[a-z][a-z0-9+.-]*:/i.test(target));
};

describe("documentation links", () => {
  it("covers the entry documents", () => {
    expect(documents).toEqual(
      expect.arrayContaining([
        "README.md",
        ".github/CONTRIBUTING.md",
        ".github/SECURITY.md",
        "docs/KUBERNETES.md",
      ]),
    );
  });

  for (const file of documents) {
    it(`${file}: every relative link points at a file that exists`, () => {
      const missing = relativeLinks(read(file)).filter(
        (target) => !existsSync(join(root, dirname(file), target)),
      );
      expect(missing).toEqual([]);
    });
  }

  it("the contributor guide names only npm scripts that exist", () => {
    const scripts = Object.keys((JSON.parse(read("package.json")) as { scripts: object }).scripts);
    const named = [...read(".github/CONTRIBUTING.md").matchAll(/npm run ([a-z:]+)/g)].map(
      (m) => m[1]!,
    );
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((name) => !scripts.includes(name))).toEqual([]);
  });

  it("the community files and the README agree that the contributor guide is in .github", () => {
    expect(read("README.md")).toContain(".github/CONTRIBUTING.md");
    expect(read(".github/CONTRIBUTING.md")).toContain("(SECURITY.md)");
    expect(existsSync(join(root, "CONTRIBUTING.md"))).toBe(false);
  });
});
