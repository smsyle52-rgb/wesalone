import { describe, expect, it } from "vitest"
import {
  imageOf,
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
