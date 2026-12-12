"use client"

import type { WorkspaceMemberPermissions } from "@chatbotx.io/database/partials"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@chatbotx.io/ui/components/ui/sidebar"
import {
  AtomIcon,
  BrainIcon,
  ChartPieIcon,
  ChevronsRight,
  CreditCardIcon,
  CrosshairIcon,
  LightbulbIcon,
  type LucideIcon,
  MegaphoneIcon,
  MessageCircleMoreIcon,
  NewspaperIcon,
  PhoneCallIcon,
  RadioIcon,
  ShoppingBagIcon,
  SlidersHorizontalIcon,
  SquareKanbanIcon,
  UsersIcon,
  WebhookIcon,
  WorkflowIcon,
  WrenchIcon,
} from "lucide-react"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import type { ComponentProps } from "react"
import { NavHelp } from "@/components/nav-help"
import { NavMain } from "@/components/nav-main"
import { NavUsage, type QuotaSummary } from "@/components/nav-usage"
import { NavUser } from "@/components/nav-user"
import { WorkspaceSwitcher } from "@/components/workspace-switcher"
import type { WorkspaceResource } from "@/features/workspaces/schema/resource"
import { authClient } from "@/lib/auth/auth-client"
import {
  hasContactsAccess,
  hasConversionsReadAccess,
  hasWorkspacePermission,
  PERMISSION_NAV,
  type WorkspacePermissionKey,
} from "@/lib/auth/permission-routes"

type SidebarNavItem = {
  title: string
  url: string
  icon: LucideIcon
  isActive?: boolean
  /** A short tag after the title, e.g. "Beta" for a section still in progress. */
  badge?: string
} & (
  | {
      permission: WorkspacePermissionKey
      /** An extra visibility rule beyond the permission check below, computed once in the workspace layout via `resolveWorkspaceRealtimeGates`. */
      visible?: boolean
    }
  // An item whose rule is not a plain permission flag has only `visible`.
  | { permission?: undefined; visible: boolean }
)

type SidebarNavSection = {
  key: string
  /** Wesal: a labelled section folds open and closed; unlabelled ones don't. */
  label?: string
  items: SidebarNavItem[]
}

const SETTINGS_GENERAL_URL_SEGMENT = "/settings/general"

// Wesal: every page of the store (its own tabs) lights up the Store item.
const STORE_SEGMENTS = [
  "products",
  "orders",
  "discount-codes",
  "product-categories",
  "product-vendors",
  "ecommerce-settings",
  "ecommerce-analytics",
]

export function AppSidebar({
  workspaceId,
  allWorkspaces,
  callHistoryNavVisible,
  canAccessManage,
  isSuperAdmin,
  permissions,
  quota,
  scheduledForDeletion = false,
  ...props
}: ComponentProps<typeof Sidebar> & {
  workspaceId: string
  allWorkspaces: WorkspaceResource[]
  /** Gates the Calls nav item: call-history permission AND a connected
   * call-capable channel. */
  callHistoryNavVisible: boolean
  canAccessManage?: boolean
  isSuperAdmin?: boolean
  // Runtime may be a partial object (the jsonb column defaults to `{}`);
  // `hasWorkspacePermission` fails closed on any missing flag.
  permissions: WorkspaceMemberPermissions
  quota: QuotaSummary
  scheduledForDeletion?: boolean
}) {
  const t = useTranslations()
  const pathname = usePathname()
  const { data: session } = authClient.useSession()
  const space = `/space/${workspaceId}`
  const isStoreActive = STORE_SEGMENTS.some((segment) =>
    pathname.startsWith(`${space}/${segment}`),
  )

  const user = {
    name: session?.user.name ?? "",
    email: session?.user.email ?? "",
    avatar: session?.user.image ?? "",
  }

  // Wesal: the core pages stay on top; sales, automation and marketing fold
  // into their own sections so the sidebar stays short.
  const sections: SidebarNavSection[] = [
    {
      key: "main",
      items: [
        {
          title: t("fields.analytics.label"),
          url: `${space}/dashboard`,
          icon: ChartPieIcon,
          permission: PERMISSION_NAV.dashboard,
        },
        {
          title: t("fields.inbox.label"),
          url: `${space}/inbox`,
          icon: MessageCircleMoreIcon,
          permission: PERMISSION_NAV.contacts,
        },
        {
          title: t("fields.contacts.label"),
          url: `${space}/contacts`,
          icon: UsersIcon,
          permission: PERMISSION_NAV.contacts,
        },
        {
          title: t("aiAgent.title"),
          url: `${space}/ai-agents`,
          icon: BrainIcon,
          permission: PERMISSION_NAV.flows,
        },
      ],
    },
    {
      key: "sales",
      label: t("sidebarGroups.sales"),
      items: [
        {
          title: t("ecommerce.title"),
          url: `${space}/products`,
          icon: ShoppingBagIcon,
          permission: PERMISSION_NAV.products,
          isActive: isStoreActive,
        },
        {
          title: t("fields.pipelines.label"),
          url: `${space}/pipelines`,
          icon: SquareKanbanIcon,
          permission: PERMISSION_NAV.pipelines,
        },
      ],
    },
    {
      key: "automation",
      label: t("sidebarGroups.automation"),
      items: [
        {
          title: t("fields.flows.label"),
          url: `${space}/flows`,
          icon: WorkflowIcon,
          permission: PERMISSION_NAV.flows,
        },
        {
          title: t("keywords.title"),
          url: `${space}/automated-responses`,
          icon: AtomIcon,
          permission: "superAdmin",
        },
        {
          title: t("triggers.title"),
          url: `${space}/triggers`,
          icon: LightbulbIcon,
          permission: PERMISSION_NAV.triggers,
        },
        {
          title: t("sequences.title"),
          url: `${space}/sequences`,
          icon: ChevronsRight,
          permission: PERMISSION_NAV.sequences,
        },
        {
          title: t("webhooks.title"),
          url: `${space}/webhooks`,
          icon: WebhookIcon,
          permission: PERMISSION_NAV.webhooks,
        },
      ],
    },
    {
      key: "marketing",
      label: t("sidebarGroups.marketing"),
      items: [
        {
          title: t("broadcasts.title"),
          url: `${space}/broadcasts`,
          icon: RadioIcon,
          permission: PERMISSION_NAV.broadcasts,
        },
        {
          title: t("ads.title"),
          url: `${space}/ads`,
          icon: MegaphoneIcon,
          permission: "superAdmin",
        },
        {
          title: t("posts.title"),
          url: `${space}/posts`,
          icon: NewspaperIcon,
          permission: PERMISSION_NAV.posts,
          badge: t("fields.beta"),
        },
        {
          // Brand label: the same word in every language.
          title: t("conversions.title"),
          url: `${space}/conversions`,
          icon: CrosshairIcon,
          visible: hasConversionsReadAccess(permissions),
        },
      ],
    },
    {
      key: "more",
      items: [
        {
          title: t("tools.title"),
          url: `${space}/tools`,
          icon: WrenchIcon,
          permission: PERMISSION_NAV.flows,
        },
        {
          title: t("whatsapp.calls.page.title"),
          url: `${space}/calls`,
          icon: PhoneCallIcon,
          permission: PERMISSION_NAV.contacts,
          visible: callHistoryNavVisible,
        },
        {
          title: t("billing.navTitle"),
          url: `${space}/pricing`,
          icon: CreditCardIcon,
          permission: "superAdmin",
        },
        {
          title: t("settings.title"),
          url: `${space}/settings/general`,
          icon: SlidersHorizontalIcon,
          permission: "superAdmin",
        },
      ],
    },
  ]

  const isNavItemVisible = (item: SidebarNavItem): boolean => {
    // `visible` overrides the default single-permission gate below for an
    // item whose rule isn't a plain permission flag (Calls, see
    // `callHistoryNavVisible`).
    if (item.visible !== undefined) {
      return item.visible
    }
    // Items gated on the `contacts` flag (Contacts, Inbox) use the shared
    // contacts-access rule, which also admits assigned-only members.
    if (item.permission === PERMISSION_NAV.contacts) {
      return hasContactsAccess(permissions)
    }
    return item.permission
      ? hasWorkspacePermission(permissions, item.permission)
      : false
  }

  const visibleSections = sections
    .map((section) => ({
      ...section,
      items: section.items.filter(isNavItemVisible).map((item) => ({
        ...item,
        disabled:
          scheduledForDeletion &&
          !item.url.endsWith(SETTINGS_GENERAL_URL_SEGMENT),
      })),
    }))
    .filter((section) => section.items.length > 0)

  return (
    <Sidebar collapsible="icon" side="right" {...props}>
      <SidebarHeader className="gap-0 px-0 py-0">
        <div className="border-b px-1">
          <WorkspaceSwitcher workspaces={allWorkspaces} />
        </div>
      </SidebarHeader>
      <SidebarContent className="gap-0">
        {visibleSections.map((section) => (
          <NavMain
            collapsible={Boolean(section.label)}
            disabledTooltip={t("workspace.deletion.navDisabledTooltip")}
            items={section.items}
            key={section.key}
            label={section.label}
          />
        ))}
      </SidebarContent>
      <SidebarFooter>
        <NavUsage
          metrics={quota.metrics}
          planStatus={quota.planStatus}
          trialEndsAt={quota.trialEndsAt}
        />
        <NavUser
          canAccessManage={canAccessManage}
          isSuperAdmin={isSuperAdmin}
          planName={quota.planName}
          user={user}
        />
        <NavHelp />
      </SidebarFooter>
    </Sidebar>
  )
}
