// @vitest-environment node

import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  findManyQuery: vi.fn(),
  findWithFullRelations: vi.fn(),
  repo: { findLastByConversation: vi.fn().mockResolvedValue([]) },
}))

vi.mock("@chatbotx.io/business", () => ({
  conversationService: {
    findManyQuery: mocks.findManyQuery,
    findWithFullRelations: mocks.findWithFullRelations,
  },
  resolveContactAvatarUrl: vi.fn(async () => null),
  resolveTenantSettings: vi.fn(async () => ({ storageUrl: "https://cdn" })),
  tagService: { listTagPreviewsByContactIds: vi.fn(async () => new Map()) },
}))
vi.mock("@chatbotx.io/database/repositories", () => ({
  contactInboxOperationalColumns: { sourceIdentityHistory: false },
  recentParticipantsRelation: { limit: 3 },
  createMessageRepository: vi.fn(async () => mocks.repo),
  getSafeSinceTime: vi.fn((value: Date | undefined) => value),
}))
vi.mock(
  "../src/features/conversations/queries/build-conversation-where",
  () => ({
    buildConversationWhere: vi.fn().mockReturnValue({}),
  }),
)

const { listConversations, findConversation } = await import(
  "../src/features/conversations/queries/list-conversations.query"
)
const { conversationContactInboxResource } = await import(
  "../src/features/conversations/schema/resource"
)
const { resolveSourceIdentity } = await import(
  "../src/features/contacts/lib/channel-identity"
)

const PHONE = "967700000001"

const buildContactInbox = (id: string, channel: string, sourceId: string) => ({
  id,
  contactId: "contact-1",
  inboxId: `inbox-${id}`,
  channel,
  source: "inboundMessage",
  sourceId,
  sourceUserId: null,
  sourceUsername: null,
  followsBusiness: null,
  followerCount: null,
  language: null,
  lastMessageAt: null,
  lastIncomingMessageAt: null,
  contactLastReadAt: null,
  referral: null,
  threadControlState: null,
  threadOwnerRole: null,
  threadControlUpdatedAt: null,
  threadOwnerExpiresAt: null,
  threadOwnerAppId: null,
  threadControlLastEvent: null,
  inbox: { id: `inbox-${id}`, name: channel, channel },
})

const conversation = {
  id: "conv-1",
  workspaceId: "ws-1",
  contactId: "contact-1",
  sourceId: null,
  lastActivityAt: new Date("2026-01-01T00:00:00Z"),
  contact: {
    id: "contact-1",
    avatar: null,
    email: "ada@example.com",
    phoneNumber: `+${PHONE}`,
    fullName: PHONE,
    firstName: PHONE,
    lastName: null,
  },
  contactInboxes: [
    buildContactInbox("wa", "whatsapp", PHONE),
    buildContactInbox("ms", "messenger", "6012345678901234"),
  ],
  assignedUser: null,
  assignedInboxTeam: null,
  conversationParticipants: [],
}

const readEverywhere = async (includeEmailAndPhone: boolean) => {
  const access = { includeEmailAndPhone }
  const input = { workspaceId: "ws-1" }
  const full = await listConversations(input, access)
  const compact = await listConversations(input, { ...access, view: "compact" })
  const found = await findConversation({ ...input, id: "conv-1" }, access)
  return [full.data[0], compact.data[0], found.data]
}

describe("a member without the email and phone permission", () => {
  beforeEach(() => {
    mocks.findManyQuery.mockResolvedValue([conversation])
    mocks.findWithFullRelations.mockResolvedValue(conversation)
    mocks.repo.findLastByConversation.mockResolvedValue([])
  })

  test("gets the number nowhere in the inbox payloads", async () => {
    for (const row of await readEverywhere(false)) {
      expect(row?.contact).toMatchObject({
        email: null,
        phoneNumber: null,
        fullName: "•••0001",
        firstName: "•••",
      })
      expect(JSON.stringify(row)).not.toContain(PHONE)
      expect(JSON.stringify(row)).not.toContain("ada@example.com")
    }
  })

  test("keeps valid contact inboxes, without the WhatsApp id row", async () => {
    const [full] = await readEverywhere(false)
    const [whatsapp, messenger] = full?.contactInboxes ?? []

    expect(conversationContactInboxResource.safeParse(whatsapp).success).toBe(
      true,
    )
    expect(resolveSourceIdentity(whatsapp as never)).toBeNull()
    expect(messenger?.sourceId).toBe("6012345678901234")
  })

  test("a member with the permission sees it all as before", async () => {
    for (const row of await readEverywhere(true)) {
      expect(row?.contact).toMatchObject({
        email: "ada@example.com",
        phoneNumber: `+${PHONE}`,
        fullName: PHONE,
      })
      expect(row?.contactInboxes[0]?.sourceId).toBe(PHONE)
    }
  })
})
