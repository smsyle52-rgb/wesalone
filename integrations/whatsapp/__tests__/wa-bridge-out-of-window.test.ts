import type {
  OutgoingContact,
  OutgoingMessage,
  SendFlowStepData,
} from "@chatbotx.io/sdk"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  isOutOfWindowBridgeSend,
  tryResendMessageViaWaBridge,
  trySendFlowStepViaWaBridge,
} from "../src/lib/wa-bridge"

const OUT_OF_WINDOW_WORKSPACE = "11767468508764852"
const OTHER_WORKSPACE = "1"
const DAY_AGO = new Date(Date.now() - 25 * 60 * 60 * 1000)

const contact = (lastIncomingMessageAt: Date | null) =>
  ({
    sourceId: "967781443642",
    lastIncomingMessageAt,
  }) as unknown as OutgoingContact

const textStep = {
  id: "step-1",
  stepType: "sendText",
  text: "مرحبًا",
  buttons: [],
} as unknown as SendFlowStepData

const message = (workspaceId: string) =>
  ({
    id: "1",
    workspaceId,
    contentType: "text",
    text: "أهلًا",
    attachments: [],
    contentAttributes: {},
  }) as unknown as OutgoingMessage

describe("out-of-window bridge sends", () => {
  const env = { ...process.env }
  const fetchMock = vi.fn()
  beforeEach(() => {
    process.env.WA_BRIDGE_URL = "http://wa-bridge:8090"
    process.env.WA_BRIDGE_TOKEN = "x".repeat(32)
    fetchMock.mockReset()
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ ids: ["true_967781443642@c.us_ABCDEF123"] }),
        {
          status: 200,
        },
      ),
    )
    vi.stubGlobal("fetch", fetchMock)
  })
  afterEach(() => {
    process.env = { ...env }
    vi.unstubAllGlobals()
  })

  test("a manual send after the window closed uses the bridge", () => {
    expect(
      isOutOfWindowBridgeSend({
        workspaceId: OUT_OF_WINDOW_WORKSPACE,
        contact: contact(DAY_AGO),
        sendFrom: "inbox",
      }),
    ).toBe(true)
  })

  test("a manual send inside the window stays on the Cloud API", () => {
    expect(
      isOutOfWindowBridgeSend({
        workspaceId: OUT_OF_WINDOW_WORKSPACE,
        contact: contact(new Date()),
        sendFrom: "inbox",
      }),
    ).toBe(false)
  })

  test("an automatic send never counts as out-of-window", () => {
    expect(
      isOutOfWindowBridgeSend({
        workspaceId: OUT_OF_WINDOW_WORKSPACE,
        contact: contact(DAY_AGO),
      }),
    ).toBe(false)
  })

  test("a forced flow step goes through the bridge", async () => {
    const result = await trySendFlowStepViaWaBridge({
      workspaceId: OUT_OF_WINDOW_WORKSPACE,
      contact: contact(DAY_AGO),
      step: textStep,
      force: true,
    })
    expect(result?.messageIds).toEqual(["wab.ABCDEF123"])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test("a flow step is not bridged without force outside the all-messages list", async () => {
    const result = await trySendFlowStepViaWaBridge({
      workspaceId: OUT_OF_WINDOW_WORKSPACE,
      contact: contact(DAY_AGO),
      step: textStep,
    })
    expect(result).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test("a refused message is resent through the bridge for an out-of-window workspace", async () => {
    const result = await tryResendMessageViaWaBridge({
      contact: contact(new Date()),
      message: message(OUT_OF_WINDOW_WORKSPACE),
    })
    expect(result?.sentCount).toBe(1)
  })

  test("a refused message is not resent for other workspaces", async () => {
    const result = await tryResendMessageViaWaBridge({
      contact: contact(new Date()),
      message: message(OTHER_WORKSPACE),
    })
    expect(result).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test("a bridge failure on resend returns null instead of throwing", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "not linked" }), { status: 503 }),
    )
    const result = await tryResendMessageViaWaBridge({
      contact: contact(new Date()),
      message: message(OUT_OF_WINDOW_WORKSPACE),
    })
    expect(result).toBeNull()
  })
})
