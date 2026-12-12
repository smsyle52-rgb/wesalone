import { FULL_WORKSPACE_MEMBER_PERMISSIONS } from "@chatbotx.io/business/workspace-member/permissions"
import {
  type WorkspaceMemberNotificationTypes,
  type WorkspaceMemberPermissions,
  type WorkspaceMemberPermissionsInput,
  workspaceMemberPermissionsSchema,
} from "@chatbotx.io/database/partials"

export function getSuperAdminPermissions(): WorkspaceMemberPermissions {
  return { ...FULL_WORKSPACE_MEMBER_PERMISSIONS }
}

/**
 * Default for a new invite: a regular support agent who sees only the
 * conversations assigned to them (plus the customer's phone/email), with no
 * admin, flows, broadcast, ecommerce or analytics access. Admins flip
 * "superAdmin" on explicitly.
 */
export function getStaffPermissions(): WorkspaceMemberPermissions {
  return {
    superAdmin: false,
    analytics: false,
    flows: false,
    contacts: false,
    onlyAssignedContacts: true,
    assignConversations: true,
    emailAndPhone: true,
    broadcast: false,
    ecommerce: false,
    triggers: false,
    webhooks: false,
    conversions: false,
  }
}

/**
 * A stored row can predate keys added later, and a super admin's row never had
 * them switched on. The form shows (and saves) the full set for a super admin
 * and `false` for a key a regular member never held — except Wesal One's
 * `assignConversations`, where absent means allowed.
 */
export function toFormPermissions(
  stored: WorkspaceMemberPermissionsInput,
): WorkspaceMemberPermissions {
  if (stored.superAdmin) {
    return getSuperAdminPermissions()
  }
  return {
    ...workspaceMemberPermissionsSchema.parse(stored),
    assignConversations: stored.assignConversations !== false,
  }
}

export function normalizeContactsPermissions(
  permissions: WorkspaceMemberPermissions,
): WorkspaceMemberPermissions {
  return {
    ...permissions,
    onlyAssignedContacts: permissions.contacts
      ? false
      : permissions.onlyAssignedContacts,
  }
}

export function isEnableAtLeastOneNotification(
  notificationTypes: Partial<WorkspaceMemberNotificationTypes>,
) {
  return (
    notificationTypes.notifyAdmin ||
    notificationTypes.newMessageToHuman ||
    notificationTypes.newOrder ||
    notificationTypes.postFailed ||
    notificationTypes.postNeedsReview ||
    notificationTypes.publishConnection
  )
}
