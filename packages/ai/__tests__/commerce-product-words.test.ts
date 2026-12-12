import { describe, expect, it } from "vitest"
import {
  imageOf,
  imagesOf,
  matchesProductWords,
  normalizeProductWords,
} from "../src/server/tools/commerce-functions"

describe("normalizeProductWords", () => {
  it("folds Arabic letter variants and drops the article", () => {
    expect(normalizeProductWords("الزيت الأفغاني")).toEqual(["زيت", "افغاني"])
    expect(normalizeProductWords("علبة كبيرة")).toEqual(["علبه", "كبيره"])
  })

  it("drops one-letter words and diacritics", () => {
    expect(normalizeProductWords("زَيت و عسل")).toEqual(["زيت", "عسل"])
  })
})

describe("matchesProductWords", () => {
  it("matches when every word is in the product name", () => {
    expect(
      matchesProductWords(
        normalizeProductWords("زيت افغاني"),
        "الزيت الأفغاني الأصلي",
      ),
    ).toBe(true)
    expect(
      matchesProductWords(normalizeProductWords("عسل سدر"), "الزيت الأفغاني"),
    ).toBe(false)
  })

  it("allows one missing word when three or more are asked", () => {
    expect(
      matchesProductWords(
        normalizeProductWords("زيت افغاني كبير"),
        "الزيت الأفغاني الأصلي",
      ),
    ).toBe(true)
  })
})

describe("imageOf", () => {
  it("returns the first https image without template variables", () => {
    expect(
      imageOf({
        images: [
          { url: "http://x/a.jpg" },
          { url: "https://x/{{id}}.jpg" },
          { url: "https://x/b.jpg" },
        ],
      } as never),
    ).toBe("https://x/b.jpg")
  })

  it("returns nothing without images", () => {
    expect(imageOf({} as never)).toBeFalsy()
  })
})

describe("imagesOf", () => {
  it("returns every sendable image in catalogue order", () => {
    expect(
      imagesOf({
        images: [
          { url: "https://x/a.jpg", type: "file" },
          { url: "http://x/b.jpg", type: "link" },
          { url: "https://x/c.jpg", type: "link" },
          { url: "https://x/{{id}}.jpg", type: "link" },
          { url: "https://x/a.jpg", type: "file" },
          { url: "https://x/d e.jpg", type: "link" },
          null,
          { url: 42 },
        ],
      }),
    ).toEqual(["https://x/a.jpg", "https://x/c.jpg"])
  })

  it("keeps at most five images", () => {
    const images = Array.from({ length: 8 }, (_, i) => ({
      url: `https://x/${i}.jpg`,
    }))
    expect(imagesOf({ images })).toEqual([
      "https://x/0.jpg",
      "https://x/1.jpg",
      "https://x/2.jpg",
      "https://x/3.jpg",
      "https://x/4.jpg",
    ])
  })

  it("returns nothing when images is not a list", () => {
    expect(imagesOf({ images: "https://x/a.jpg" })).toEqual([])
    expect(imagesOf({})).toEqual([])
  })
})
