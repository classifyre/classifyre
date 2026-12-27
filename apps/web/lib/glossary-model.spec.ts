import {
  isPlainReading,
  modelLines,
  readingOf,
  searchObjects,
  verbOf,
  type GlossaryPropertyDto,
  type ModelObjectDto,
} from "./glossary-model";

const property = (over: Partial<GlossaryPropertyDto>) =>
  ({
    id: over.name,
    label: over.name,
    valueTerm: null,
    reading: null,
    identifies: false,
    status: "APPROVED",
    from: null,
    ...over,
  }) as GlossaryPropertyDto;
const object = (
  id: string,
  properties: GlossaryPropertyDto[],
  broader: string[] = [],
) =>
  ({
    id,
    key: id,
    term: id,
    properties,
    broader: broader.map((one) => ({ id: one })),
  }) as unknown as ModelObjectDto;
const pointsAt = (id: string) => ({ id }) as GlossaryPropertyDto["valueTerm"];

const customer = object("customer", [
  property({ name: "number", identifies: true }),
]);
const line = object("line", [
  property({
    name: "ordered_by",
    valueTerm: pointsAt("customer"),
    reading: "{object} is ordered by {value}",
  }),
  property({
    name: "shop",
    valueTerm: pointsAt("elsewhere"),
  }),
]);

it("reads the words between the two names, and writes them back", () => {
  expect(verbOf("{object} is ordered by {value}")).toBe("is ordered by");
  expect(verbOf(null)).toBeNull();
  expect(readingOf("  belongs   to ")).toBe("{object} belongs to {value}");
  expect(readingOf(" ")).toBeNull();
  expect(isPlainReading("{value} orders {object}")).toBe(false);
  expect(isPlainReading(readingOf("orders"))).toBe(true);
});

it("draws a line to the identity of an object in view, and none to others", () => {
  const vip = object(
    "vip",
    [
      property({
        name: "invited_by",
        label: "Invited by",
        valueTerm: pointsAt("customer"),
        status: "DRAFT",
      }),
      // Drawn at the object it comes from.
      property({
        name: "parent",
        valueTerm: pointsAt("customer"),
        from: pointsAt("customer") as never,
      }),
    ],
    ["customer", "elsewhere"],
  );
  expect(modelLines([customer, line, vip])).toMatchObject([
    {
      from: "line",
      to: "customer",
      property: "ordered_by",
      toProperty: "number",
      label: "is ordered by",
      proposed: false,
    },
    {
      from: "vip",
      property: "invited_by",
      label: "Invited by",
      proposed: true,
    },
    { kind: "broader", from: "vip", to: "customer", label: null },
  ]);
});

it("finds objects by their properties, too", () => {
  expect(searchObjects([customer, line], "ORDERED").map((o) => o.id)).toEqual([
    "line",
  ]);
  expect(searchObjects([customer, line], " ")).toHaveLength(2);
});
