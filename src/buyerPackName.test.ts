import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname);

/** Names this file has had. People see one now: "Buyer pack". */
const OLD_NAMES =
  /buyer (proof|pitch|readout|deck|qbr)\b|generate buyer (?!pack)|proof pack|pitch deck|proof deck|deck builder|live (web )?deck\b|this deck is|deck passcode|unlock deck/i;

/** Words typed into search, and lists of things to match, are not shown to anyone. */
const NOT_SHOWN = new Set(["keywords", "tags", "aliases"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__generated__" ? [] : sourceFiles(path);
    if (!/\.tsx?$/.test(entry.name)) return [];
    return /\.test\.|^whatsNew/.test(entry.name) ? [] : [path];
  });
}

function oldNamesIn(path: string): string[] {
  const text = readFileSync(path, "utf8");
  if (!OLD_NAMES.test(text.replace(/\s+/g, " "))) return [];
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
      NOT_SHOWN.has(node.name.text)
    ) {
      return;
    }
    const words =
      ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) || ts.isTemplateTail(node)
        ? node.text.replace(/\s+/g, " ").trim()
        : "";
    if (OLD_NAMES.test(words)) {
      const { line } = file.getLineAndCharacterOfPosition(node.getStart());
      found.push(`${relative(SRC, path)}:${line + 1} ${words}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("the page a client sends a buyer", () => {
  it("is called a buyer pack everywhere it is named", () => {
    expect(sourceFiles(SRC).flatMap(oldNamesIn)).toEqual([]);
  });
});
