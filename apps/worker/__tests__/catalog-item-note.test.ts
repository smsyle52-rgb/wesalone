import { describe, expect, test } from "vitest"
import { getCatalogItemNote } from "../src/integration/handlers/automated-response/catalog-item-note"

const catalogReference = {
  source: "metaCatalog",
  catalogId: "567752579105444",
  retailerId: "xs2gb92lwj",
}

describe("getCatalogItemNote", () => {
  test("gives the agent the code of an item that is not linked to a product", () => {
    const contentAttributes = {
      referredProduct: { catalogReference, product: null },
    }
    const arabic = getCatalogItemNote({ contentAttributes, language: "ar-YE" })
    expect(arabic).toContain("ملاحظة من النظام")
    expect(arabic).toContain("xs2gb92lwj")
    const english = getCatalogItemNote({ contentAttributes, language: null })
    expect(english).toContain("System note")
    expect(english).toContain("xs2gb92lwj")
  })

  test("names an item that is linked to a product", () => {
    const contentAttributes = {
      referredProduct: {
        catalogReference,
        product: {
          productId: "1",
          name: "غرفة المزرعة",
          imageUrl: null,
          price: 40_000,
          currency: "YER",
        },
      },
    }
    expect(getCatalogItemNote({ contentAttributes, language: "ar" })).toContain(
      "«غرفة المزرعة»",
    )
    expect(getCatalogItemNote({ contentAttributes, language: "en" })).toContain(
      '"غرفة المزرعة"',
    )
  })

  test("keeps the code to one short line", () => {
    const note = getCatalogItemNote({
      contentAttributes: {
        referredProduct: {
          catalogReference: {
            ...catalogReference,
            retailerId: `a\nb${"c".repeat(500)}`,
          },
          product: null,
        },
      },
      language: "en",
    })
    expect(note).toContain("a bccc")
    expect(note).not.toContain("\n")
    expect(note?.length).toBeLessThan(400)
  })

  test("says nothing about a message that names no item", () => {
    for (const contentAttributes of [
      null,
      undefined,
      {},
      { quotedSourceId: "wamid.1" },
      { referredProduct: { catalogReference: { retailerId: "x" } } },
    ]) {
      expect(
        getCatalogItemNote({ contentAttributes, language: "ar" }),
      ).toBeUndefined()
    }
  })
})
