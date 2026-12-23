/**
 * Two rules for the comments in the repository, both easy to break without any build failing.
 *
 * A comment says what the code is for and why. It does not say at which step of a plan it was written, so no
 * comment names a numbered phase.
 *
 * In the folders listed in `documented`, every file says what it is for before its first declaration, and every
 * exported declaration has a doc comment. A folder joins the list when it is complete and does not leave it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..");

const documented = [
  "packages/core/src",
  "packages/bot/src",
  "packages/protocol/src",
  "apps/server/src",
  "apps/web/src/boot",
  "apps/web/src/bot",
  "apps/web/src/core",
  "apps/web/src/engine",
  "apps/web/src/game",
  "apps/web/src/i18n",
  "apps/web/src/input",
  "apps/web/src/net",
  "apps/web/src/practice",
  "apps/web/src/render",
  "apps/web/src/replay",
  "apps/web/src/telemetry",
  "apps/web/src/testing",
  "apps/web/src/ui",
  "apps/web/src/versus",
];

const searched = [".github", "apps", "deploy", "packages", "scripts", "tests"];
const skipped = new Set(["node_modules", "dist", "dist-single", "golden", "__pycache__"]);

const filesUnder = (folder: string): string[] =>
  readdirSync(join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    if (skipped.has(entry.name)) return [];
    const path = `${folder}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(path) : [path];
  });

const parse = (path: string): ts.SourceFile =>
  ts.createSourceFile(path, readFileSync(join(root, path), "utf8"), ts.ScriptTarget.Latest, true);

/** The text of every comment of a TypeScript or JavaScript file; strings that look like comments are not. */
const commentsOf = (source: ts.SourceFile): string[] => {
  const found = new Map<number, string>();
  const visit = (node: ts.Node): void => {
    for (const range of [
      ...(ts.getLeadingCommentRanges(source.text, node.pos) ?? []),
      ...(ts.getTrailingCommentRanges(source.text, node.end) ?? []),
    ]) {
      found.set(range.pos, source.text.slice(range.pos, range.end));
    }
    node.getChildren(source).forEach(visit);
  };
  visit(source);
  return [...found.values()];
};

describe("comments", () => {
  it("name no phase of a plan", () => {
    const offenders = searched.flatMap(filesUnder).flatMap((path) => {
      let texts: string[];
      if (/\.(ts|js|mjs|cjs)$/.test(path)) texts = commentsOf(parse(path));
      else if (/\.(py|sh|ya?ml|css|sql)$/.test(path))
        texts = [readFileSync(join(root, path), "utf8")];
      else return [];
      return texts.some((text) => /\bphase \d/i.test(text)) ? [path] : [];
    });
    expect(offenders).toEqual([]);
  });

  const sources = documented
    .flatMap(filesUnder)
    .filter((path) => path.endsWith(".ts") && !/\.(test|d)\.ts$/.test(path));

  it("open every documented file", () => {
    const offenders = sources.filter((path) => {
      const source = parse(path);
      const first = source.statements.find((statement) => !ts.isImportDeclaration(statement));
      const end = first ? first.getStart(source) : source.text.length;
      return !source.text.slice(0, end).includes("/**");
    });
    expect(offenders).toEqual([]);
  });

  it("stand above every export of a documented file", () => {
    const offenders = sources.flatMap((path) => {
      const source = parse(path);
      const names = new Set<string>();
      return source.statements.flatMap((statement) => {
        const exported =
          ts.canHaveModifiers(statement) &&
          ts
            .getModifiers(statement)
            ?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
        if (!exported) return [];
        const name = ts.isVariableStatement(statement)
          ? statement.declarationList.declarations[0]!.name.getText(source)
          : ((statement as ts.FunctionDeclaration).name?.text ?? "default");
        // The overloads of a function share the comment above the first one.
        if (names.has(name)) return [];
        names.add(name);
        return ts.getJSDocCommentsAndTags(statement).length ? [] : [`${path}: ${name}`];
      });
    });
    expect(offenders).toEqual([]);
  });
});
