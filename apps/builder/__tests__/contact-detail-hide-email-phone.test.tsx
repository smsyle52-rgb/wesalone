import type { WorkspaceMemberPermissions } from "@chatbotx.io/database/partials"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, test, vi } from "vitest"
import type { GetContactResponse } from "@/features/contacts/schema/query"
import { MemberPermissionsProvider } from "@/features/workspace-members/provider/member-permissions-context"

// Stable identities: the field-building effect depends on both.
const translate = (key: string) => key
const formatter = { number: (value: number) => String(value) }
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => translate,
  useFormatter: () => formatter,
}))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock("@/hooks/routing", () => ({ useWorkspaceId: () => "ws-1" }))

const contact = {
  id: "contact-1",
  workspaceId: "ws-1",
  firstName: "Ada",
  lastName: "Lovelace",
  fullName: "Ada Lovelace",
  email: "ada@example.com",
  phoneNumber: "+967700000001",
  gender: null,
  timezone: null,
  customFields: [],
} as unknown as GetContactResponse

const storeState = {
  conversations: [{ id: "conv-1", contactInboxes: [], contact }],
}
vi.mock("@/features/chat/store/chat-store-provider", () => ({
  useChatStore: (selector: (state: typeof storeState) => unknown) =>
    selector(storeState),
}))
vi.mock(
  "@/features/integration-whatsapp/calling/voip/use-outbound-call-mode",
  () => ({ useOutboundCallMode: () => ({}) }),
)
vi.mock(
  "@/features/integration-whatsapp/calling/voip/whatsapp-voip-call-context",
  () => ({ useOptionalWhatsappVoipCallContext: () => null }),
)
vi.mock(
  "@/features/integration-whatsapp/calling/request-call-permission-dialog",
  () => ({ RequestCallPermissionDialog: () => null }),
)
vi.mock(
  "@/features/integration-whatsapp/calling/voip/use-whatsapp-call-starter",
  () => ({ useWhatsappCallStarter: () => ({}) }),
)
vi.mock("@/features/contacts/utils", () => ({ useAvatarUrl: () => undefined }))
vi.mock("@/features/contact-filter/lib/timezone", () => ({
  getBrowserTimezone: () => "UTC",
}))
vi.mock("@/features/custom-fields/contact-custom-field-manage", () => ({
  ContactCustomFieldManage: () => null,
}))
vi.mock("@/features/contacts/reset-contact-custom-fields-dialog", () => ({
  ResetContactCustomFieldsDialog: () => null,
}))
vi.mock("@/features/contacts/edit-contact-field", () => ({
  EditContactField: () => null,
}))

const { ContactDetail } = await import("@/features/contacts/contact-detail")

let container: HTMLDivElement
let root: Root

const renderFor = (permissions: Partial<WorkspaceMemberPermissions>) => {
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    root.render(
      <MemberPermissionsProvider
        permissions={permissions as WorkspaceMemberPermissions}
      >
        <ContactDetail activeConversationId="conv-1" contact={contact} />
      </MemberPermissionsProvider>,
    )
  })
  return container.textContent ?? ""
}

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe("ContactDetail email and phone rows", () => {
  test("are left out for a member without the permission", () => {
    const text = renderFor({ emailAndPhone: false })

    expect(text).toContain("fields.firstName.label")
    expect(text).not.toContain("fields.phoneNumber.label")
    expect(text).not.toContain("fields.email.label")
  })

  test.each([
    { emailAndPhone: true },
    { superAdmin: true },
  ])("are shown for %o", (permissions) => {
    const text = renderFor(permissions)

    expect(text).toContain("fields.phoneNumber.label")
    expect(text).toContain("+967700000001")
    expect(text).toContain("fields.email.label")
  })
})
