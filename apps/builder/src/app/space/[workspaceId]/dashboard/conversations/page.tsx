import { ConversationsDashboard } from "@chatbotx.io/analytics-nextjs/components/conversations-dashboard"
import { getIdFromParams } from "@chatbotx.io/utils"
import { notFound } from "next/navigation"
import type { SearchParams } from "nuqs/server"
import { AnalyticsFilterStoreSync } from "@/features/analytics/components/analytics-channel-filter"
import { AnalyticsExportButton } from "@/features/analytics/components/analytics-export-button"
import { resolveReportTimezone } from "@/features/analytics/lib/report-timezone"
import { loadSharedFilters } from "@/features/analytics/lib/shared-filter-params"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"

type PageProps = {
  params: Promise<{ workspaceId: string }>
  searchParams: Promise<SearchParams>
}

export default async function ConversationsAnalyticsPage({
  params,
  searchParams,
}: PageProps) {
  const workspaceId = getIdFromParams(await params, "workspaceId")
  if (!workspaceId) {
    return notFound()
  }

  const userAndWorkspace = await getCurrentUserAndTargetWorkspace(workspaceId)
  if (
    !(
      userAndWorkspace &&
      hasWorkspacePermission(
        userAndWorkspace.targetWorkspaceMember.permissions,
        "analytics",
      )
    )
  ) {
    return notFound()
  }

  const { targetWorkspace } = userAndWorkspace
  const reportTimezone = resolveReportTimezone(targetWorkspace)
  const timezone =
    reportTimezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const initialFilters = await loadSharedFilters(searchParams)

  return (
    <div className="flex flex-col gap-4">
      <ConversationsDashboard
        channelFilter={
          <>
            <AnalyticsFilterStoreSync />
            <AnalyticsExportButton section="conversations" />
          </>
        }
        defaultSearchParams={{
          workspaceId,
          timezone,
        }}
        initialFilters={initialFilters}
        reportTimezone={reportTimezone}
        workspaceCreatedAt={targetWorkspace.createdAt}
      />
    </div>
  )
}
