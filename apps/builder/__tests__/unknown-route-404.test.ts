// @vitest-environment node

import { readdirSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, test } from "vitest"
import {
  APP_TOP_LEVEL_SEGMENTS,
  isPublicRoute,
  isUnknownRoute,
} from "../src/lib/public-routes"

const APP_DIR = join(import.meta.dirname, "../src/app")

/** Folders under src/app, with route groups `(name)` replaced by their folders. */
function topLevelSegmentsOnDisk() {
  const segments = new Set<string>()
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        continue
      }
      if (entry.name.startsWith("(") && entry.name.endsWith(")")) {
        visit(join(dir, entry.name))
      } else {
        segments.add(entry.name)
      }
    }
  }
  visit(APP_DIR)
  return [...segments].sort()
}

describe("isUnknownRoute", () => {
  test("APP_TOP_LEVEL_SEGMENTS matches the folders of src/app", () => {
    // A new top-level page folder missing from the list would be served to
    // visitors without a session. Add it to APP_TOP_LEVEL_SEGMENTS.
    expect([...APP_TOP_LEVEL_SEGMENTS].sort()).toEqual(topLevelSegmentsOnDisk())
  })

  test("a path no page can live at is unknown, so it reaches the 404 page", () => {
    for (const pathname of [
      "/no-such-page",
      "/wp-admin",
      "/goals",
      "/spaces/1",
      "/llms.txt",
    ]) {
      expect(isUnknownRoute(pathname), pathname).toBe(true)
    }
  })

  test("the home page and every app path stay known", () => {
    for (const pathname of [
      "/",
      "/space/1/inbox",
      "/channels/create",
      "/admin",
      "/manage/users",
      "/account/delete",
      "/webchat/1",
    ]) {
      expect(isUnknownRoute(pathname), pathname).toBe(false)
    }
  })

  test("private app paths still need a session", () => {
    for (const pathname of ["/space/1/inbox", "/channels/create", "/admin"]) {
      expect(isPublicRoute(pathname) || isUnknownRoute(pathname)).toBe(false)
    }
  })

  test("robots.txt, the sitemap and llms.txt are public", () => {
    for (const pathname of ["/robots.txt", "/sitemap.xml", "/llms.txt"]) {
      expect(isPublicRoute(pathname), pathname).toBe(true)
    }
  })
})
