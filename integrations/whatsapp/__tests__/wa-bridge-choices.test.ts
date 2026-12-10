import type { OutgoingContact, SendFlowStepData } from "@chatbotx.io/sdk"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  pickWaBridgeChoice,
  waBridgeStepChoices,
} from "../src/api/wa-bridge-choices"
import { trySendFlowStepViaWaBridge } from "../src/lib/wa-bridge"

const ALL_MESSAGES_WORKSPACE = "11761402707397258"

const menu = {
  id: "10",
  stepType: "whatsappOptionList",
  text: "أهلًا وسهلًا بكم في مدارس أجيال سبأ",
  buttonId: "11",
  buttonLabel: "القائمة",
  options: [
    { id: "21", title: "📝 التسجيل والقبول", description: "السن المقبول" },
    { id: "22", title: "💰 الرسوم الدراسية" },
    { id: "23", title: "📍 موقع المدرسة" },
  ],
}

const textWithButtons = {
  id: "30",
  stepType: "sendText",
  text: "اختر",
  buttons: [
    { id: "31", label: "السعر", buttonType: "startAnotherNode" },
    {
      id: "32",
      label: "الموقع",
      buttonType: "openWebsite",
      beforeStep: { url: "https://example.com" },
    },
    { id: "33", label: "الفروع", buttonType: "startAnotherNode" },
  ],
}

describe("waBridgeStepChoices", () => {
  test("numbers every list row in order", () => {
    expect(waBridgeStepChoices(menu)).toEqual([
      { id: "21", label: "📝 التسجيل والقبول" },
      { id: "22", label: "💰 الرسوم الدراسية" },
      { id: "23", label: "📍 موقع المدرسة" },
    ])
  })

  test("leaves link buttons out of the numbering", () => {
    expect(waBridgeStepChoices(textWithButtons)).toEqual([
      { id: "31", label: "السعر" },
      { id: "33", label: "الفروع" },
    ])
  })

  test("a step without choices has none", () => {
    expect(waBridgeStepChoices({ stepType: "sendImage", buttons: [] })).toEqual(
      [],
    )
    expect(waBridgeStepChoices(null)).toEqual([])
  })
})

describe("pickWaBridgeChoice", () => {
  const choices = waBridgeStepChoices(menu)

  test("picks by number, in Latin or Arabic digits", () => {
    expect(pickWaBridgeChoice(choices, "2")?.id).toBe("22")
    expect(pickWaBridgeChoice(choices, " ٣ ")?.id).toBe("23")
    expect(pickWaBridgeChoice(choices, "1.")?.id).toBe("21")
  })

  test("picks by title without its emoji or hamza", () => {
    expect(pickWaBridgeChoice(choices, "التسجيل والقبول")?.id).toBe("21")
    expect(pickWaBridgeChoice(choices, "موقع المدرسه")?.id).toBe("23")
  })

  test("anything else is a plain message", () => {
    expect(pickWaBridgeChoice(choices, "4")).toBeNull()
    expect(pickWaBridgeChoice(choices, "0")).toBeNull()
    expect(pickWaBridgeChoice(choices, "كم الرسوم؟")).toBeNull()
    expect(pickWaBridgeChoice(choices, "")).toBeNull()
    expect(pickWaBridgeChoice([], "1")).toBeNull()
  })
})

describe("trySendFlowStepViaWaBridge", () => {
  const contact = {
    sourceId: "967777113795",
    lastIncomingMessageAt: new Date(),
  } as unknown as OutgoingContact
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubEnv("WA_BRIDGE_URL", "http://bridge")
    vi.stubEnv("WA_BRIDGE_TOKEN", "token")
    fetchMock.mockResolvedValue(
      Response.json({ ids: ["true_967777113795@c.us_ABCDEF12"] }),
    )
    vi.stubGlobal("fetch", fetchMock)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  const sentBody = () =>
    JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string) as {
      text: string
      media: { url: string; mimeType: string }[]
    }

  test("sends a list menu as text with its rows numbered", async () => {
    const result = await trySendFlowStepViaWaBridge({
      workspaceId: ALL_MESSAGES_WORKSPACE,
      contact,
      step: menu as unknown as SendFlowStepData,
    })
    expect(result?.messageIds).toEqual(["wab.ABCDEF12"])
    expect(sentBody().text).toBe(
      "أهلًا وسهلًا بكم في مدارس أجيال سبأ\n\n1. 📝 التسجيل والقبول\n2. 💰 الرسوم الدراسية\n3. 📍 موقع المدرسة",
    )
  })

  test("numbers flow buttons and prints link buttons with their URL", async () => {
    await trySendFlowStepViaWaBridge({
      workspaceId: ALL_MESSAGES_WORKSPACE,
      contact,
      step: textWithButtons as unknown as SendFlowStepData,
    })
    expect(sentBody().text).toBe(
      "اختر\n1. السعر\n2. الفروع\n• الموقع: https://example.com",
    )
  })

  test("sends a video step as a video file", async () => {
    await trySendFlowStepViaWaBridge({
      workspaceId: ALL_MESSAGES_WORKSPACE,
      contact,
      step: {
        id: "40",
        stepType: "sendVideo",
        mode: "file",
        url: "https://cdn.example.com/test.mp4",
        buttons: [],
      } as unknown as SendFlowStepData,
    })
    expect(sentBody().media).toEqual([
      expect.objectContaining({
        url: "https://cdn.example.com/test.mp4",
        mimeType: "video/mp4",
      }),
    ])
  })
})
