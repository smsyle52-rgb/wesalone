import { isValidTimezone } from "@chatbotx.io/utils/timezone"

// Workspaces whose Contacts and Conversations reports count days in the
// workspace's own time zone. Everywhere else a day is the viewer's own, so a
// shop that lays its report beside an ad account's, whose day turns at another
// hour, cannot match the two.
const WORKSPACE_DAY_REPORT_IDS = new Set(["11828646285045480"])

/** The zone whose midnights bound the workspace's report days, or undefined for the viewer's own days. */
export function resolveReportTimezone(workspace: {
  id: string
  timezone: string
}): string | undefined {
  return WORKSPACE_DAY_REPORT_IDS.has(workspace.id) &&
    isValidTimezone(workspace.timezone)
    ? workspace.timezone
    : undefined
}
