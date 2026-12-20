/**
 * Wesal: workspaces whose inbox may send WhatsApp messages through the
 * WhatsApp Web bridge (a linked device of the number's WhatsApp Business app)
 * instead of the Cloud API. Only an agent's own inbox message takes that route,
 * and only when the Cloud API cannot carry it: the 24-hour customer-service
 * window is closed, or a video is larger than the Cloud API's 16MB cap.
 *
 * Everything else — replies inside the window, bot replies, flows, templates,
 * broadcasts — stays on the official Cloud API (coexistence) unchanged.
 */
export const WA_BRIDGE_WORKSPACE_IDS: readonly string[] = [
  "11767468508764852",
  "11617037325598720",
  "11617037734543360",
  "11761402707397258",
  "11750564628532208",
  // Abu Hashem store: bridge-only (Meta refused the number), see
  // WA_BRIDGE_ALL_MESSAGES_WORKSPACE_IDS.
  "11617037597900800",
  // Fantastic (فانتستك): bridge-only, same setup as Abu Hashem.
  "11798546055790168",
  // Moscow Tour: Meta stopped delivering its Cloud API replies (Dec 2026);
  // same setup as Mohammed Muftah — Cloud API inbound, replies via the bridge.
  "11798823284731812",
  // Zeo Saba on the new server (see WA_BRIDGE_OUT_OF_WINDOW_WORKSPACE_IDS).
  "11829217189624320",
]

/**
 * Wesal: workspaces added to a bridge list from the environment, so a new
 * customer can be given the QR link (and its routing) by editing `app.env`
 * instead of shipping code. Comma-separated workspace ids. Read on each call;
 * in a browser bundle `process.env` has none of these, which only leaves the
 * client's larger-attachment allowance on the hardcoded lists.
 */
const readEnvWorkspaceIds = (name: string): readonly string[] => {
  const raw = typeof process === "undefined" ? undefined : process.env?.[name]
  return raw
    ? raw
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    : []
}

const ENV_WORKSPACE_IDS = "WA_BRIDGE_WORKSPACE_IDS"
const ENV_ALL_MESSAGES_WORKSPACE_IDS = "WA_BRIDGE_ALL_MESSAGES_WORKSPACE_IDS"
const ENV_OUT_OF_WINDOW_WORKSPACE_IDS = "WA_BRIDGE_OUT_OF_WINDOW_WORKSPACE_IDS"

export const isWaBridgeWorkspace = (
  workspaceId: string | null | undefined,
): boolean => {
  if (!workspaceId) {
    return false
  }
  const id = String(workspaceId)
  // An id listed for all-messages or out-of-window routing is a bridge
  // workspace too, so one env entry is enough to switch a workspace on.
  return (
    WA_BRIDGE_WORKSPACE_IDS.includes(id) ||
    readEnvWorkspaceIds(ENV_WORKSPACE_IDS).includes(id) ||
    readEnvWorkspaceIds(ENV_ALL_MESSAGES_WORKSPACE_IDS).includes(id) ||
    readEnvWorkspaceIds(ENV_OUT_OF_WINDOW_WORKSPACE_IDS).includes(id)
  )
}

/**
 * Wesal: bridge workspaces whose inbox agents may still send a WhatsApp
 * message after the 24-hour window closes (the worker carries it through the
 * bridge). WhatsApp only: Messenger and Instagram stay gated by their window.
 */
export const WA_BRIDGE_OUT_OF_WINDOW_WORKSPACE_IDS: readonly string[] = [
  // Zeo Saba (Queen of Saba)
  "11767468508764852",
  // Zeo Saba on the new server: the env list reaches the server only, so the
  // browser's composer needs the id here to stay open after the window closes.
  "11829217189624320",
]

export const isWaBridgeOutOfWindowWorkspace = (
  workspaceId: string | null | undefined,
): boolean =>
  Boolean(workspaceId) &&
  (WA_BRIDGE_OUT_OF_WINDOW_WORKSPACE_IDS.includes(String(workspaceId)) ||
    readEnvWorkspaceIds(ENV_OUT_OF_WINDOW_WORKSPACE_IDS).includes(
      String(workspaceId),
    ))

/**
 * Wesal: bridge workspaces whose Cloud API accepts messages but Meta never
 * delivers them (the WhatsApp Business Account is blocked for a payment
 * method error, 141006). Every message the bridge can carry — bot and AI
 * agent replies included, inside the 24h window too — goes through the
 * WhatsApp Web bridge first, and falls back to the Cloud API when the bridge
 * cannot send it (number not linked, daily cap reached).
 */
export const WA_BRIDGE_ALL_MESSAGES_WORKSPACE_IDS: readonly string[] = [
  "11617037734543360",
  "11761402707397258",
  "11750564628532208",
  // No Cloud API number at all: inbound arrives from the bridge through a
  // manual WhatsApp integration, and every reply must leave through it.
  "11617037597900800",
  "11798546055790168",
  // Moscow Tour: see WA_BRIDGE_WORKSPACE_IDS.
  "11798823284731812",
]

export const isWaBridgeAllMessagesWorkspace = (
  workspaceId: string | null | undefined,
): boolean =>
  Boolean(workspaceId) &&
  (WA_BRIDGE_ALL_MESSAGES_WORKSPACE_IDS.includes(String(workspaceId)) ||
    readEnvWorkspaceIds(ENV_ALL_MESSAGES_WORKSPACE_IDS).includes(
      String(workspaceId),
    ))

/**
 * A message the bridge sends is stored with sourceId `wab.<key id>`, where the
 * key id is WhatsApp's own message id (the last part of whatsapp-web.js's
 * `true_<chat>_<key id>`). The Cloud API echo of that same message arrives
 * later with a `wamid.` that wraps the same key id, so the coexistence import
 * can find the bridge row and adopt the wamid instead of adding a duplicate.
 */
export const WA_BRIDGE_SOURCE_ID_PREFIX = "wab."

/**
 * Media id of a file an inbound message carried through the bridge (bridge-
 * only workspaces). The bytes are served by the bridge at `/media/<id>`, not
 * by the Graph API.
 */
export const WA_BRIDGE_MEDIA_ID_PREFIX = "wab-media:"

export const isWaBridgeMediaId = (mediaId: string): boolean =>
  mediaId.startsWith(WA_BRIDGE_MEDIA_ID_PREFIX)

const BRIDGE_ID = /^(?:true|false)_[^_]+_([A-Za-z0-9]+)/
const KEY_ID = /^[A-Za-z0-9]{8,64}$/

export const toWaBridgeSourceId = (bridgeId: string): string => {
  const keyId = BRIDGE_ID.exec(bridgeId)?.[1]
  return keyId ? `${WA_BRIDGE_SOURCE_ID_PREFIX}${keyId}` : bridgeId
}

/**
 * The WhatsApp key id inside a Cloud API `wamid.` (base64 of a Thrift-compact
 * struct: the chat id first, the key id last). Null when it does not parse.
 */
export const wamidKeyId = (wamid: string): string | null => {
  if (!wamid.startsWith("wamid.")) {
    return null
  }
  let decoded: string
  try {
    decoded = Buffer.from(wamid.slice(6), "base64").toString("latin1")
  } catch {
    return null
  }
  const runs = decoded.match(/[A-Za-z0-9]{8,64}/g)
  const last = runs?.at(-1)
  return last && KEY_ID.test(last) ? last : null
}

/** Cloud API caps video and audio at 16MB. */
export const WA_CLOUD_API_MAX_MEDIA_BYTES = 16 * 1000 * 1000

/**
 * Bridge workspaces may attach video, audio and documents up to 100MB — a
 * 3-4 minute phone video. WhatsApp Web itself takes far larger files.
 */
export const WA_BRIDGE_MAX_ATTACHMENT_MB = 100

/** A little under 24h so a send racing the boundary never hits Meta's 131047. */
export const WA_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000 - 5 * 60 * 1000

export const isWaServiceWindowClosed = (
  lastIncomingMessageAt: Date | string | null | undefined,
  now = Date.now(),
): boolean => {
  if (!lastIncomingMessageAt) {
    return true
  }
  const ts = new Date(lastIncomingMessageAt).getTime()
  if (!Number.isFinite(ts)) {
    return true
  }
  return now - ts > WA_SERVICE_WINDOW_MS
}
