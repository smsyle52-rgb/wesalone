import { describe, expect, it } from "vitest"
import ar from "../messages/ar.json"
import en from "../messages/en.json"
import { PUBLIC_PATHS, SECTOR_SLUGS, SECTORS } from "../src/features/site/data"

/**
 * The public site (features/site) renders all of its copy from `site.*` in
 * the message files, and reads arrays (sections, FAQ, conversations) with
 * `t.raw`, which the i18n key checker cannot see into. These tests keep the
 * Arabic and English sites the same shape so a page cannot silently lose a
 * section in one language.
 */

type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

function shape(value: Json, path = "site"): string[] {
  if (Array.isArray(value)) {
    return [
      `${path}[${value.length}]`,
      ...value.flatMap((item, index) => shape(item, `${path}[${index}]`)),
    ]
  }
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      shape(child, `${path}.${key}`),
    )
  }
  return [path]
}

const site = { ar: ar.site as Json, en: en.site as Json }
const UNSOLD_CHANNELS = /telegram|تيليجرام/i

describe("public site copy", () => {
  it("has the same keys and list lengths in Arabic and English", () => {
    expect(shape(site.ar).sort()).toEqual(shape(site.en).sort())
  })

  it("has copy and a back-and-forth conversation for every industry", () => {
    for (const slug of SECTOR_SLUGS) {
      for (const locale of [ar, en]) {
        const sector = locale.site.sectors.items[SECTORS[slug]]
        expect(sector.name).toBeTruthy()
        expect(sector.useCases.length).toBeGreaterThan(0)
        const speakers = sector.conversation.map((message) => message.from)
        expect(speakers[0]).toBe("customer")
        expect(speakers.at(-1)).toBe("agent")
      }
    }
  })

  it("lists every industry page as a public path", () => {
    for (const slug of SECTOR_SLUGS) {
      expect(PUBLIC_PATHS).toContain(`/sectors/${slug}`)
    }
  })

  it("does not market channels the site no longer sells", () => {
    const text = JSON.stringify(site.ar) + JSON.stringify(site.en)
    expect(text).not.toMatch(UNSOLD_CHANNELS)
  })
})
