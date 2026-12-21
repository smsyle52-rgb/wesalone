// Wesal: one-off WhatsApp full-history export.
//
// Links to a number as a WhatsApp *Desktop* companion with full history sync,
// so the phone sends its whole chat history (WhatsApp Web only gets the last
// weeks). Read-only: it never sends a message or a read receipt. Writes the
// one-to-one chats to OUT/fullsync-<TAG>.json in the same shape as the
// bridge's /export ({ done, at, chats: [{ phone, name, messages: [...] }] }).
//
// Env: PHONE (international digits, for the pairing code), TAG, OUT (default
// /out), PAIR_CODE (fixed 8-character code, stays the same across
// reconnects), BROWSER (default macOS:Desktop), IDLE_DONE_MIN (minutes without a history chunk that count as done,
// default 20), LOGOUT_WHEN_DONE=1 to unlink the device once finished.
import fs from "node:fs"
import path from "node:path"
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  getContentType,
  isJidBroadcast,
  isJidGroup,
  isJidNewsletter,
  isLidUser,
  normalizeMessageContent,
  useMultiFileAuthState,
} from "baileys"

const PHONE = (process.env.PHONE || "").replace(/\D/g, "")
const TAG = process.env.TAG || "export"
const OUT = process.env.OUT || "/out"
const IDLE_DONE_MS = Number(process.env.IDLE_DONE_MIN || 20) * 60_000
const LOGOUT_WHEN_DONE = process.env.LOGOUT_WHEN_DONE === "1"

const outFile = path.join(OUT, `fullsync-${TAG}.json`)
const codeFile = path.join(OUT, `pairing-${TAG}.txt`)
const authDir = path.join(OUT, `auth-${TAG}`)

const log = (msg, extra = {}) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), msg, ...extra }))

// jid -> { name, messages: Map<id, msg> }
const chats = new Map()
const lidToPn = new Map()
const names = new Map()
let chunks = 0
let lastChunkAt = 0
let lastProgress = null
let fullComplete = false
let done = false

const toNum = (v) => (v == null ? 0 : Number(v?.toNumber ? v.toNumber() : v))

const isOneToOne = (jid) =>
  Boolean(jid) &&
  !isJidGroup(jid) &&
  !isJidBroadcast(jid) &&
  !isJidNewsletter(jid) &&
  jid !== "status@broadcast"

const textOf = (content) => {
  if (!content) return ""
  return (
    content.conversation ||
    content.extendedTextMessage?.text ||
    content.imageMessage?.caption ||
    content.videoMessage?.caption ||
    content.documentMessage?.caption ||
    content.documentMessage?.fileName ||
    content.buttonsResponseMessage?.selectedDisplayText ||
    content.listResponseMessage?.title ||
    content.templateButtonReplyMessage?.selectedDisplayText ||
    content.interactiveResponseMessage?.body?.text ||
    content.templateMessage?.hydratedTemplate?.hydratedContentText ||
    content.locationMessage?.name ||
    ""
  )
}

const chatFor = (jid) => {
  let c = chats.get(jid)
  if (!c) {
    c = { name: null, messages: new Map() }
    chats.set(jid, c)
  }
  return c
}

const addMessage = (m) => {
  const jid = m.key?.remoteJid
  if (!(isOneToOne(jid) && m.key?.id && m.message)) return
  const content = normalizeMessageContent(m.message)
  const type = getContentType(content)
  if (
    !type ||
    type === "protocolMessage" ||
    type === "reactionMessage" ||
    type === "senderKeyDistributionMessage"
  ) {
    return
  }
  const body = textOf(content)
  const hasMedia = /image|video|audio|document|sticker/i.test(type)
  if (!(body || hasMedia)) return
  chatFor(jid).messages.set(m.key.id, {
    fromMe: Boolean(m.key.fromMe),
    at: toNum(m.messageTimestamp),
    type: type.replace(/Message$/, ""),
    body,
  })
  if (!m.key.fromMe && m.pushName) names.set(jid, m.pushName)
}

const phoneOf = (jid) => {
  const user = jid.split("@")[0].split(":")[0]
  if (isLidUser(jid)) {
    const pn = lidToPn.get(jid) || lidToPn.get(user)
    return pn ? pn.split("@")[0].split(":")[0] : null
  }
  return user
}

const snapshot = () => {
  const list = []
  for (const [jid, c] of chats) {
    if (c.messages.size === 0) continue
    const messages = [...c.messages.values()].sort((a, b) => a.at - b.at)
    list.push({
      phone: phoneOf(jid),
      jid,
      name: c.name || names.get(jid) || null,
      messages,
    })
  }
  list.sort(
    (a, b) => (b.messages.at(-1)?.at || 0) - (a.messages.at(-1)?.at || 0),
  )
  const total = list.reduce((n, c) => n + c.messages.length, 0)
  const oldest = list.reduce(
    (o, c) => Math.min(o, c.messages[0]?.at || Number.POSITIVE_INFINITY),
    Number.POSITIVE_INFINITY,
  )
  const tmp = `${outFile}.tmp`
  fs.writeFileSync(
    tmp,
    JSON.stringify({
      done,
      at: Date.now(),
      chunks,
      progress: lastProgress,
      fullComplete,
      chats: list,
    }),
  )
  fs.renameSync(tmp, outFile)
  return {
    chats: list.length,
    messages: total,
    oldest: Number.isFinite(oldest) ? new Date(oldest * 1000).toISOString() : null,
  }
}

let sock
let snapTimer
let reconnects = 0

async function start() {
  fs.mkdirSync(authDir, { recursive: true })
  const { state, saveCreds } = await useMultiFileAuthState(authDir)
  // WhatsApp drops a client whose web version is stale; use the live one.
  let version
  try {
    ;({ version } = await fetchLatestBaileysVersion())
    log("wa version", { version })
  } catch (err) {
    log("wa version lookup failed", { err: String(err?.message || err) })
  }
  sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: state,
    browser: (() => {
      // BROWSER="macOS:Desktop" (default) — the Desktop app gets full history.
      const [os, app] = (process.env.BROWSER || "macOS:Desktop").split(":")
      return (Browsers[os] || Browsers.macOS)(app || "Desktop")
    })(),
    syncFullHistory: true,
    shouldSyncHistoryMessage: () => true,
    markOnlineOnConnect: false,
    printQRInTerminal: false,
  })
  sock.ev.on("creds.update", saveCreds)

  if (!(state.creds.registered || PHONE)) {
    log("PHONE is required for the pairing code")
    process.exit(1)
  }
  let codeRequested = false

  sock.ev.on("connection.update", async (u) => {
    // The socket is ready for a pairing request once it offers a QR.
    if (u.qr && !state.creds.registered && !codeRequested) {
      codeRequested = true
      try {
        const code = await sock.requestPairingCode(
          PHONE,
          process.env.PAIR_CODE || undefined,
        )
        fs.writeFileSync(codeFile, `${code}\n`)
        log("pairing code ready", { code })
      } catch (err) {
        log("pairing code failed", { err: String(err?.message || err) })
      }
    }
    if (u.connection === "open") {
      reconnects = 0
      log("connected", { me: sock.user?.id })
    }
    if (u.connection === "close") {
      const code = u.lastDisconnect?.error?.output?.statusCode
      log("connection closed", { code })
      if (code === DisconnectReason.loggedOut || done) {
        finish()
        return
      }
      reconnects += 1
      if (!sock.authState.creds.registered && reconnects > 30) {
        log("giving up: could not pair")
        process.exit(2)
      }
      setTimeout(start, Math.min(60_000, 3000 * reconnects))
    }
  })

  sock.ev.on("messaging-history.set", (h) => {
    chunks += 1
    lastChunkAt = Date.now()
    if (h.progress != null) lastProgress = h.progress
    for (const m of h.lidPnMappings || []) {
      if (m?.lid && m?.pn) lidToPn.set(m.lid, m.pn)
    }
    for (const c of h.contacts || []) {
      const nm = c.name || c.notify || c.verifiedName
      if (c.id && nm) names.set(c.id, nm)
      if (c.id && isLidUser(c.id) && c.phoneNumber) lidToPn.set(c.id, c.phoneNumber)
      if (c.lid && c.id && !isLidUser(c.id)) lidToPn.set(c.lid, c.id)
    }
    for (const c of h.chats || []) {
      if (!isOneToOne(c.id)) continue
      const chat = chatFor(c.id)
      if (c.name) chat.name = c.name
      if (c.pnJid && isLidUser(c.id)) lidToPn.set(c.id, c.pnJid)
      for (const hm of c.messages || []) if (hm?.message) addMessage(hm.message)
    }
    for (const m of h.messages || []) addMessage(m)
    log("history chunk", {
      n: chunks,
      syncType: h.syncType,
      progress: h.progress,
      got: (h.messages || []).length,
      ...snapshot(),
    })
  })

  sock.ev.on("messaging-history.status", (s) => {
    log("history status", s)
    if (s.syncType === 2 && s.status === "complete") fullComplete = true
  })
}

function finish() {
  if (done && !snapTimer) return
  done = true
  clearInterval(snapTimer)
  snapTimer = null
  const stats = snapshot()
  log("export finished", stats)
  const exit = () => process.exit(0)
  if (LOGOUT_WHEN_DONE && sock) {
    sock.logout().then(exit, exit)
  } else {
    setTimeout(exit, 1000)
  }
}

snapTimer = setInterval(() => {
  if (!lastChunkAt) return
  const stats = snapshot()
  const idle = Date.now() - lastChunkAt
  if (fullComplete || idle > IDLE_DONE_MS) {
    log("history looks complete", { fullComplete, idleMin: Math.round(idle / 60_000), ...stats })
    finish()
  }
}, 60_000)

for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, finish)

start().catch((err) => {
  log("start failed", { err: String(err?.stack || err) })
  process.exit(1)
})
