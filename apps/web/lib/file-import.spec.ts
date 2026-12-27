import { fileProblemOf, glossaryFormatOf } from "./file-import";
import { SemanticApiError } from "./semantic-api";

const refused = (body: unknown) =>
  Object.assign(new Error("Response returned an error code"), {
    response: new Response(JSON.stringify(body), { status: 400 }),
  });

describe("why a file is not read", () => {
  it("takes the reason of the API from either client", async () => {
    const body = {
      code: "invalid",
      message: "The file is not valid.",
      details: ["/datasets/0 must have name", 7],
      file: "a.yaml",
    };
    const seen = {
      code: "invalid",
      message: "The file is not valid.",
      details: ["/datasets/0 must have name"],
      file: "a.yaml",
    };
    expect(await fileProblemOf(refused(body), "Failed")).toEqual(seen);
    expect(
      await fileProblemOf(new SemanticApiError("x", 400, body), "Failed"),
    ).toEqual(seen);
  });

  it("falls back to what is known", async () => {
    expect((await fileProblemOf(refused(null), "Failed")).message).toBe(
      "Failed",
    );
    expect(
      (await fileProblemOf(refused({ message: ["a", "b"] }), "Failed")).message,
    ).toBe("a b");
    expect((await fileProblemOf(new Error("offline"), "Failed")).message).toBe(
      "offline",
    );
    expect((await fileProblemOf("?", "Failed")).message).toBe("Failed");
  });
});

describe("the format of a glossary file", () => {
  it.each([
    ["terms.csv", "term,definition", "csv"],
    ["shop.ontology.yaml", "version: 0.3.0.dev0", "ossie"],
    ["shop.yml", "", "ossie"],
    ["terms.jsonld", '{"@graph": []}', "skos"],
    ["shop.json", '{"version": "0.3.0.dev0", "concepts": []}', "ossie"],
    ["terms.json", '{"@context": {}, "concepts": []}', "skos"],
  ])("%s", (name, content, format) => {
    expect(glossaryFormatOf({ name, content })).toBe(format);
  });
});
