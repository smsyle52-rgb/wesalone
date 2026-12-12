import { afterEach, describe, expect, it, vi } from "vitest"

const { postMock } = vi.hoisted(() => ({ postMock: vi.fn() }))

vi.mock("ky", async () => {
  const actual = await vi.importActual<typeof import("ky")>("ky")
  return { ...actual, default: { ...actual.default, post: postMock } }
})

import { createMessageTemplate } from "../src/api/waba"
import type { WhatsappAuthValue } from "../src/schema"

const auth = {
  metadata: { wabaId: "waba-1" },
  tokens: { accessToken: "token-1" },
} as unknown as WhatsappAuthValue

describe("createMessageTemplate", () => {
  afterEach(() => postMock.mockReset())

  it("sends the template as JSON so Graph reads its fields", async () => {
    postMock.mockReturnValue({
      json: vi.fn().mockResolvedValue({ id: "t-1", status: "PENDING" }),
    })
    const data = {
      name: "furniture_offer",
      language: "ar",
      category: "MARKETING",
      components: [{ type: "BODY", text: "hi" }],
    }

    await expect(
      createMessageTemplate(auth, data as never),
    ).resolves.toMatchObject({ id: "t-1" })

    const [url, options] = postMock.mock.calls[0]
    expect(url).toContain("/waba-1/message_templates")
    // A string `body` goes out as text/plain and Graph answers
    // "(#100) The parameter name is required".
    expect(options.json).toEqual(data)
    expect(options.body).toBeUndefined()
  })
})
