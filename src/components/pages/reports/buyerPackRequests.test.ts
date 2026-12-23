import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSchema, parse, validate } from "graphql";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

/** What the sheet's buttons send. It is plain text, which the Relay compiler never sees. */
const requests = [
  ...read("src/components/pages/reports/BuyerProofPackSheet.tsx").matchAll(
    /const ([A-Z_]+) = `\s*(mutation [^`]+)`/g,
  ),
].map((match) => [match[1], match[2]] as const);

describe("the buyer pack sheet's buttons", () => {
  const schema = buildSchema(read("schema_clients.graphql"), { assumeValid: true });

  it("each have a request", () => {
    expect(requests.map(([name]) => name)).toContain("CREATE_BUYER_PACK_MUTATION");
  });

  it.each(requests)("%s asks only for what the server accepts", (_name, text) => {
    expect(validate(schema, parse(text)).map((error) => error.message)).toEqual([]);
  });
});
