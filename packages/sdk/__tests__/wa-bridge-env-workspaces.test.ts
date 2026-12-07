import { afterEach, describe, expect, it, vi } from "vitest"
import {
  isWaBridgeAllMessagesWorkspace,
  isWaBridgeOutOfWindowWorkspace,
  isWaBridgeWorkspace,
} from "../src/lib/shared/wa-bridge"

const NEW_WS = "11999999999999999"

describe("bridge workspaces from the environment", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("keeps the hardcoded lists when nothing is set", () => {
    expect(isWaBridgeWorkspace("11798823284731812")).toBe(true)
    expect(isWaBridgeWorkspace(NEW_WS)).toBe(false)
    expect(isWaBridgeAllMessagesWorkspace(NEW_WS)).toBe(false)
    expect(isWaBridgeOutOfWindowWorkspace(NEW_WS)).toBe(false)
  })

  it("adds a QR-only workspace from WA_BRIDGE_WORKSPACE_IDS", () => {
    vi.stubEnv("WA_BRIDGE_WORKSPACE_IDS", ` 123, ${NEW_WS} ,`)
    expect(isWaBridgeWorkspace(NEW_WS)).toBe(true)
    expect(isWaBridgeAllMessagesWorkspace(NEW_WS)).toBe(false)
  })

  it("an all-messages entry also makes it a bridge workspace", () => {
    vi.stubEnv("WA_BRIDGE_ALL_MESSAGES_WORKSPACE_IDS", NEW_WS)
    expect(isWaBridgeAllMessagesWorkspace(NEW_WS)).toBe(true)
    expect(isWaBridgeWorkspace(NEW_WS)).toBe(true)
  })

  it("an out-of-window entry also makes it a bridge workspace", () => {
    vi.stubEnv("WA_BRIDGE_OUT_OF_WINDOW_WORKSPACE_IDS", NEW_WS)
    expect(isWaBridgeOutOfWindowWorkspace(NEW_WS)).toBe(true)
    expect(isWaBridgeWorkspace(NEW_WS)).toBe(true)
  })

  it("ignores empty ids", () => {
    vi.stubEnv("WA_BRIDGE_WORKSPACE_IDS", ",,")
    expect(isWaBridgeWorkspace("")).toBe(false)
    expect(isWaBridgeWorkspace(null)).toBe(false)
  })
})
