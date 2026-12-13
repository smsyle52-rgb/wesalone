import type { SelectOption } from "@chatbotx.io/ui/components/form/select-field"
import type { MultiSelectGroup } from "@chatbotx.io/ui/components/ui/sersavan/multi-select"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useTranslations } from "next-intl"
import { useCallback, useMemo } from "react"
import type { InboxTeamResource } from "@/features/inbox-teams/schema/resource"
import { useWorkspaceId } from "@/hooks/routing"
import { orpc } from "@/lib/orpc/query"
import { maxPerPage } from "@/lib/shared-request"

/** Shared by the hook and by code that needs a fresh list (realtime). */
export const workspaceMembersQueryOptions = (workspaceId: string) =>
  orpc.workspaceMembersAPI.listWorkspaceMembersAuthenticatedAPI.queryOptions({
    input: { workspaceId, perPage: maxPerPage },
  })

export const useWorkspaceMembers = (
  workspaceId: string | undefined,
  options?: { enabled?: boolean },
) =>
  useQuery({
    ...workspaceMembersQueryOptions(workspaceId ?? ""),
    enabled: Boolean(workspaceId) && (options?.enabled ?? true),
    select: (res) => res.data,
  })

// Inbox teams are managed by the commercially licensed enterprise tree, which
// Wesal One does not ship (see features/inbox-teams/schema/resource.ts), so
// there is no API to ask and never a team to offer. Same shape as a query so
// the call sites stay upstream's.
const NO_INBOX_TEAMS: InboxTeamResource[] = []

export const useInboxTeams = (
  _workspaceId: string | undefined,
  _options?: { enabled?: boolean },
) => ({
  data: NO_INBOX_TEAMS,
  isPending: false,
  isError: false,
  error: null,
})

/** The one label rule for a workspace member shown as an assignee. */
export const workspaceMemberLabel = (member: {
  user?: { name?: string | null } | null
}) => member.user?.name ?? "--"

export const useInvalidateUsers = () => {
  const queryClient = useQueryClient()

  return useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey:
            orpc.workspaceMembersAPI.listWorkspaceMembersAuthenticatedAPI.key(),
        }),
      ]),
    [queryClient],
  )
}

type ContactAssigneeOptionsProps = {
  autoGroup?: boolean
  includeAll?: boolean
  includeUnassigned?: boolean
  enabled?: boolean
}

const useContactAssigneeOptionsState = (
  props?: ContactAssigneeOptionsProps,
) => {
  const {
    autoGroup = true,
    includeAll = false,
    includeUnassigned = false,
  } = props || {}

  const t = useTranslations()
  const workspaceId = useWorkspaceId()
  const { data: workspaceMembers = [], isPending: isWorkspaceMembersPending } =
    useWorkspaceMembers(workspaceId, {
      enabled: props?.enabled,
    })
  const { data: inboxTeams = [], isPending: isInboxTeamsPending } =
    useInboxTeams(workspaceId, {
      enabled: props?.enabled,
    })
  const options = useMemo(() => {
    const result: SelectOption[] = [
      {
        label: t("fields.teamMembers.label"),
        value: "agents",
        children: workspaceMembers.map((v) => ({
          label: workspaceMemberLabel(v),
          value: `u_${v.user?.id}`,
        })),
      },
      {
        label: t("inboxTeams.title"),
        value: "inbox-teams",
        children: inboxTeams.map((v) => ({
          label: v.name,
          value: `t_${v.id}`,
        })),
      },
    ]

    if (includeUnassigned) {
      result.unshift({
        label: t("assignAdmin.unAssigned"),
        value: "unassigned",
      })
    }

    if (includeAll) {
      result.unshift({
        label: t("broadcasts.filters.all"),
        value: "all",
      })
    }
    if (autoGroup) {
      return result
    }

    return result
      .flatMap((v) => v.children ?? [])
      .filter(Boolean) as SelectOption[]
  }, [
    workspaceMembers,
    inboxTeams,
    autoGroup,
    includeAll,
    includeUnassigned,
    t,
  ])

  return {
    options,
    isPending: isWorkspaceMembersPending || isInboxTeamsPending,
  }
}

export const useContactAssigneeOptionsWithStatus = (
  props?: ContactAssigneeOptionsProps,
) => useContactAssigneeOptionsState(props)

export const useContactAssigneeOptions = (
  props?: ContactAssigneeOptionsProps,
) => useContactAssigneeOptionsState(props).options

export type ContactAssigneeMultiSelectConfig = {
  /** Group headings; default to the translated team members / inbox teams titles. */
  groupLabels?: { agents: string; teams: string }
  /**
   * What an agent option's value carries after `u_`: the `User` id (default,
   * what contact assignment uses) or the `WorkspaceMember` id (what pipelines
   * store as assignees).
   */
  agentValue?: "userId" | "memberId"
}

export const useContactAssigneeMultiSelectOptions = ({
  groupLabels,
  agentValue = "userId",
}: ContactAssigneeMultiSelectConfig = {}): MultiSelectGroup[] => {
  const t = useTranslations()
  const workspaceId = useWorkspaceId()
  const { data: workspaceMembers = [] } = useWorkspaceMembers(workspaceId)
  const { data: inboxTeams = [] } = useInboxTeams(workspaceId)
  const agentsHeading = groupLabels?.agents ?? t("fields.teamMembers.label")
  const teamsHeading = groupLabels?.teams ?? t("inboxTeams.title")
  return useMemo(
    () => [
      {
        heading: agentsHeading,
        options: workspaceMembers.map((v) => ({
          label: workspaceMemberLabel(v),
          value: `u_${agentValue === "memberId" ? v.id : v.user?.id}`,
        })),
      },
      {
        heading: teamsHeading,
        options: inboxTeams.map((v) => ({
          label: v.name,
          value: `t_${v.id}`,
        })),
      },
    ],
    [workspaceMembers, inboxTeams, agentsHeading, teamsHeading, agentValue],
  )
}
