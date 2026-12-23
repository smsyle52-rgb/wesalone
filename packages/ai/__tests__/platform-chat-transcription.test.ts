import { afterEach, describe, expect, test, vi } from "vitest"

const config = {
  apiKey: "test",
  deployment: "chat",
  endpoint: "https://proxy.test/",
  model: "",
}

vi.mock("../src/server/platform-provider", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPlatformAzureFoundryChatConfig: () => config,
}))

import { transcribeWithPlatformChatModel } from "../src/server/gemini-transcription"

const audio = { audio: new Uint8Array([1]), mimeType: "audio/ogg" }

describe("transcribeWithPlatformChatModel", () => {
  afterEach(() => vi.unstubAllGlobals())

  test.each([
    "gpt-chat",
    "claude-chat",
  ])("skips %s, which refuses audio input", async (model) => {
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    config.model = model
    await expect(transcribeWithPlatformChatModel(audio)).resolves.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test("still asks a model that accepts audio", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ choices: [{ message: { content: "مرحبا" } }] }),
    )
    vi.stubGlobal("fetch", fetchMock)
    config.model = "gemini-chat"
    const result = await transcribeWithPlatformChatModel(audio)
    expect(result?.text).toBe("مرحبا")
  })
})
