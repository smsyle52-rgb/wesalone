import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { OggCompatibleAudio } from "@/features/messages/components/ogg-compatible-audio"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Mobile/15E148 Safari/604.1"
const MAC_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15"
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

describe("OggCompatibleAudio", () => {
  let container: HTMLDivElement
  let root: Root
  const onError = vi.fn()

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    // Every browser here claims it can play the clip, as recent iPhones do.
    vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue(
      "probably",
    )
    onError.mockClear()
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  const render = async (userAgent: string, mimeType: string) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent)
    // The support check is cached per page load, so each test loads it fresh.
    vi.resetModules()
    const module = await import(
      "@/features/messages/components/ogg-compatible-audio"
    )
    const Audio: typeof OggCompatibleAudio = module.OggCompatibleAudio
    act(() =>
      root.render(
        <Audio
          mimeType={mimeType}
          onError={onError}
          src="https://files.test/a"
        />,
      ),
    )
  }

  test.each([
    ["iPhone", IPHONE],
    ["Mac Safari", MAC_SAFARI],
  ])("decodes a voice note on %s even when it claims support", async (_, ua) => {
    await render(ua, "audio/ogg; codecs=opus")
    expect(container.querySelector("audio")).toBeNull()
    expect(container.querySelector("button")).not.toBeNull()
  })

  test("keeps the native player on Android and for other formats", async () => {
    await render(ANDROID_CHROME, "audio/ogg")
    expect(container.querySelector("audio")).not.toBeNull()
    await render(IPHONE, "audio/mp4")
    expect(container.querySelector("audio")).not.toBeNull()
  })

  test("never lets the player grow wider than its bubble", async () => {
    // Browsers give a player a fixed 300px, more than a bubble has on a phone:
    // the play button of the business's own voice notes ended up off screen.
    await render(ANDROID_CHROME, "audio/ogg")
    expect(
      container.querySelector("audio")?.classList.contains("max-w-full"),
    ).toBe(true)
  })

  test("switches to the decoder when native ogg playback fails", async () => {
    await render(ANDROID_CHROME, "audio/ogg")
    act(() => {
      container.querySelector("source")?.dispatchEvent(new Event("error"))
    })
    expect(container.querySelector("button")).not.toBeNull()
    expect(onError).not.toHaveBeenCalled()
  })
})
