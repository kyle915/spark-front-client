import { inflateSync } from "node:zlib";

const stream = (body: string) => {
  const at = body.indexOf("stream\n") + "stream\n".length;
  const bytes = body.slice(at);
  // A short stream is stored as it is.
  if (!body.slice(0, at).includes("/FlateDecode")) return bytes;
  return inflateSync(Buffer.from(bytes, "latin1")).toString("latin1");
};

/** What each glyph code of a font stands for, from its ToUnicode table. */
function letters(table: string): { width: number; of: Map<string, string> } {
  const of = new Map<string, string>();
  const width = /begincodespacerange\s*<([0-9A-F]+)>/i.exec(table)?.[1].length ?? 4;
  const text = (hex: string) =>
    (hex.match(/.{4}/g) ?? []).map((unit) => String.fromCharCode(parseInt(unit, 16))).join("");
  const pairs = /^<([0-9A-F]+)> <([0-9A-F]+)>(?: <([0-9A-F]+)>)?$/gim;
  for (const [, from, to, start] of table.matchAll(pairs)) {
    if (from.length !== width) continue;
    if (!start) {
      if (to !== "F".repeat(width)) of.set(from.toUpperCase(), text(to));
      continue;
    }
    for (let code = parseInt(from, 16); code <= parseInt(to, 16); code += 1) {
      const shift = code - parseInt(from, 16);
      of.set(
        code.toString(16).toUpperCase().padStart(width, "0"),
        String.fromCharCode(parseInt(start, 16) + shift),
      );
    }
  }
  return { width, of };
}

/**
 * The words on each page of a PDF that Chromium printed, with no spaces. A page
 * can look right in print styles and still come out blank on paper, so this
 * reads the file itself.
 */
export function pdfPages(file: Buffer): string[] {
  const objects = new Map<string, string>();
  for (const [, id, body] of file.toString("latin1").matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) {
    objects.set(id, body);
  }
  const read = (owner: string, content: string): string => {
    const fonts = new Map<string, ReturnType<typeof letters>>();
    let out = "";
    let font: ReturnType<typeof letters> | undefined;
    for (const [, name, hex, form] of content.matchAll(
      /\/(F\d+) [\d.]+ Tf|<([0-9A-F]+)> Tj|\/(X\d+) Do/gi,
    )) {
      if (name) {
        if (!fonts.has(name)) {
          const id = new RegExp(`/${name} (\\d+) 0 R`).exec(owner)?.[1] ?? "";
          const table = /\/ToUnicode (\d+) 0 R/.exec(objects.get(id) ?? "")?.[1] ?? "";
          fonts.set(name, letters(objects.has(table) ? stream(objects.get(table)!) : ""));
        }
        font = fonts.get(name);
      } else if (hex && font) {
        for (let i = 0; i < hex.length; i += font.width) {
          out += font.of.get(hex.slice(i, i + font.width).toUpperCase()) ?? "";
        }
      } else if (form) {
        const id = new RegExp(`/${form} (\\d+) 0 R`).exec(owner)?.[1] ?? "";
        const body = objects.get(id) ?? "";
        if (/\/Subtype \/Form/.test(body)) out += read(body.split("stream\n")[0], stream(body));
      }
    }
    return out;
  };
  return [...objects.values()]
    .filter((body) => /\/Type \/Page\b/.test(body))
    .map((page) => {
      const content = objects.get(/\/Contents (\d+) 0 R/.exec(page)?.[1] ?? "");
      return content ? read(page, stream(content)).replace(/\s/g, "") : "";
    });
}
