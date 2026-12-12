import { beforeEach, describe, expect, test, vi } from "vitest"

const state = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  url: null as string | null,
  acceptLanguage: null as string | null,
}))

vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      get: () => (state.cookie ? { value: state.cookie } : undefined),
    }),
  headers: () =>
    Promise.resolve({
      get: (name: string) =>
        name === "x-url"
          ? state.url
          : name === "accept-language"
            ? state.acceptLanguage
            : null,
    }),
}))

const { getUserLocale } = await import("@/lib/locale")

beforeEach(() => {
  state.cookie = undefined
  state.url = null
  state.acceptLanguage = "en-US,en;q=0.9"
})

describe("getUserLocale", () => {
  test("an English browser opens the dashboard in Arabic", async () => {
    state.url = "https://wesal.one/space/1/inbox"
    await expect(getUserLocale()).resolves.toBe("ar")
  })

  test("an English browser opens sign-in in Arabic", async () => {
    state.url = "https://wesal.one/login"
    await expect(getUserLocale()).resolves.toBe("ar")
  })

  test("the public pages still follow the browser language", async () => {
    state.url = "https://wesal.one/pricing"
    await expect(getUserLocale()).resolves.toBe("en")
    state.url = "https://wesal.one/"
    await expect(getUserLocale()).resolves.toBe("en")
  })

  test("a chosen language always wins", async () => {
    state.cookie = "en"
    state.url = "https://wesal.one/space/1/inbox"
    await expect(getUserLocale()).resolves.toBe("en")
  })

  test("no request URL falls back to Arabic", async () => {
    await expect(getUserLocale()).resolves.toBe("ar")
  })
})
