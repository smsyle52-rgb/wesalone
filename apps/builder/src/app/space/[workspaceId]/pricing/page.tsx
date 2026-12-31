import {
  platformSubscriptionService,
  pointPurchaseOrderService,
  pointWalletService,
  usageMeteringService,
  WESAL_ONE_PLANS,
  workspaceService,
} from "@chatbotx.io/business"
import { getIdFromParams } from "@chatbotx.io/utils"
import { getTranslations } from "next-intl/server"
import {
  isPlatformSubscriptionPaymentsEnabled,
  isPointPurchasesEnabled,
} from "@/env"
import { PointPurchaseView } from "@/features/plans/point-purchase-view"
import { PointsUsageCard } from "@/features/plans/points-usage-card"
import { PricingView } from "@/features/plans/pricing-view"
import { listSubscriptionPaymentsForWorkspace } from "@/features/plans/queries"

// Workspaces whose billing page shows the token usage board in place of the
// points card. The board is a small read-only service of its own behind
// `/usage/` on the same host: it checks the sign-in and the membership itself,
// follows this page's theme and sets the frame's height, so the height below
// only holds the first paint.
// Such a workspace sees its points balance nowhere else: the low-balance banner
// and the owner's email follow the platform-wide mode only, not the workspaces
// enforced early through AI_POINTS_ENFORCE_WORKSPACE_IDS.
const TOKEN_USAGE_BOARD_WORKSPACE_IDS = new Set(["11828646285045480"])

export default async function PricingPage(props: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = getIdFromParams(await props.params, "workspaceId")
  const t = await getTranslations()
  const [submissions, subscription, workspace] = await Promise.all([
    isPlatformSubscriptionPaymentsEnabled()
      ? listSubscriptionPaymentsForWorkspace(workspaceId)
      : Promise.resolve([]),
    platformSubscriptionService.getForWorkspace(workspaceId),
    workspaceService.findById({ id: workspaceId }),
  ])
  const [balance, pointProducts, pointOrders, usageSummary] = await Promise.all(
    [
      pointWalletService.getWalletBalance(workspace.ownerId),
      isPointPurchasesEnabled()
        ? pointPurchaseOrderService.listActiveProducts()
        : Promise.resolve([]),
      isPointPurchasesEnabled()
        ? pointPurchaseOrderService.listForUser(workspace.ownerId)
        : Promise.resolve([]),
      usageMeteringService.getUsageSummary(workspaceId),
    ],
  )

  return (
    <div className="space-y-6">
      {TOKEN_USAGE_BOARD_WORKSPACE_IDS.has(workspaceId) ? (
        <iframe
          className="block h-[1500px] w-full border-0"
          src="/usage/"
          title={t("billing.navTitle")}
        />
      ) : (
        <PointsUsageCard balance={balance} usageSummary={usageSummary} />
      )}
      {isPointPurchasesEnabled() && (
        <PointPurchaseView
          orders={pointOrders}
          products={pointProducts}
          workspaceId={workspaceId}
        />
      )}
      <PricingView
        paymentsEnabled={isPlatformSubscriptionPaymentsEnabled()}
        plans={WESAL_ONE_PLANS}
        submissions={submissions}
        subscription={subscription}
        workspaceId={workspaceId}
      />
    </div>
  )
}
