import {
  and,
  db,
  eq,
  gt,
  gte,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
} from "@chatbotx.io/database/client"
import type { BillableUsageCategory } from "@chatbotx.io/database/partials"
import {
  billableUsageEventModel,
  pointGrantModel,
  pointWalletModel,
} from "@chatbotx.io/database/schema"
import { ChatbotXException } from "../errors"
import { env } from "../keys"
import {
  InsufficientPointsError,
  pointWalletService,
  toVisiblePoints,
} from "../point-wallet/service"
import {
  actualCostMicroUsd,
  defaultReservationMicroPoints,
  type LanguageUsage,
  languageUsageMicroPoints,
  USAGE_RATE_VERSION,
  unitUsageMicroPoints,
} from "./rates"

export type ReserveUsageOptions = {
  workspaceId: string
  operationId: string
  category: BillableUsageCategory
  provider?: string
  model?: string
  estimatedMicroPoints?: bigint
  metadata?: Record<string, unknown>
}

export type UsageReservation = {
  enabled: boolean
  operationId: string
  eventId?: string
}

const requireWorkspaceOwner = async (workspaceId: string) => {
  const workspace = await db.query.workspaceModel.findFirst({
    where: { id: workspaceId },
    columns: { ownerId: true },
  })
  if (!workspace) {
    throw new ChatbotXException("Workspace not found")
  }
  return workspace.ownerId
}

const getAvailableMicroPoints = async (
  walletId: string,
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
) => {
  const now = new Date()
  const grants = await tx
    .select({ remaining: pointGrantModel.remainingMicroPoints })
    .from(pointGrantModel)
    .where(
      and(
        eq(pointGrantModel.walletId, walletId),
        eq(pointGrantModel.status, "active"),
        gt(pointGrantModel.remainingMicroPoints, "0"),
        lte(pointGrantModel.startsAt, now),
        or(
          isNull(pointGrantModel.expiresAt),
          gt(pointGrantModel.expiresAt, now),
        ),
      ),
    )
  return grants.reduce((sum, row) => sum + BigInt(row.remaining), 0n)
}

const getReservedMicroPoints = async (
  walletId: string,
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  exceptEventId?: string,
) => {
  const conditions = [
    eq(billableUsageEventModel.walletId, walletId),
    eq(billableUsageEventModel.status, "reserved"),
  ]
  if (exceptEventId) {
    conditions.push(ne(billableUsageEventModel.id, exceptEventId))
  }
  const [row] = await tx
    .select({
      total: sql<string>`coalesce(sum(${billableUsageEventModel.reservedMicroPoints}), 0)`,
    })
    .from(billableUsageEventModel)
    .where(and(...conditions))
  return BigInt(row?.total ?? "0")
}

/**
 * The mode actually in force right now: `shadow` becomes `enforce` once
 * AI_POINTS_ENFORCE_FROM has passed.
 */
const effectiveMode = (
  workspaceId?: string | null,
): "off" | "shadow" | "enforce" => {
  const mode = env.AI_POINTS_ENFORCEMENT_MODE
  if (
    mode === "shadow" &&
    env.AI_POINTS_ENFORCE_FROM &&
    Date.now() >= Date.parse(env.AI_POINTS_ENFORCE_FROM)
  ) {
    return "enforce"
  }
  if (mode === "shadow" && workspaceId && isEarlyEnforcedWorkspace(workspaceId)) {
    return "enforce"
  }
  return mode
}

/** Wesal: workspaces enforced ahead of the platform (`AI_POINTS_ENFORCE_WORKSPACE_IDS`). */
const isEarlyEnforcedWorkspace = (workspaceId: string): boolean =>
  (env.AI_POINTS_ENFORCE_WORKSPACE_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .includes(String(workspaceId))

/** When enforcement is scheduled to begin, if it has not begun yet. */
const scheduledEnforcementStart = (): Date | null =>
  effectiveMode() === "shadow" && env.AI_POINTS_ENFORCE_FROM
    ? new Date(env.AI_POINTS_ENFORCE_FROM)
    : null

const reserve = async (
  opts: ReserveUsageOptions,
): Promise<UsageReservation> => {
  if (effectiveMode() === "off") {
    return { enabled: false, operationId: opts.operationId }
  }
  const ownerId = await requireWorkspaceOwner(opts.workspaceId)
  const requested =
    opts.estimatedMicroPoints ?? defaultReservationMicroPoints(opts.category)

  return db.transaction(async (tx) => {
    const wallet = await pointWalletService.getOrCreateWallet(ownerId, tx)
    const [lockedWallet] = await tx
      .select({ status: pointWalletModel.status })
      .from(pointWalletModel)
      .where(eq(pointWalletModel.id, wallet.id))
      .for("update")
    if (lockedWallet?.status !== "active") {
      throw new ChatbotXException(
        "Point wallet is not active",
        "walletInactive",
        402,
      )
    }

    const existing = await tx.query.billableUsageEventModel.findFirst({
      where: { operationId: opts.operationId },
      columns: { id: true, status: true },
    })
    if (existing) {
      if (existing.status === "settled") {
        throw new ChatbotXException(
          "This AI operation was already completed",
          "usageOperationAlreadySettled",
          409,
        )
      }
      if (existing.status === "reserved") {
        throw new ChatbotXException(
          "This AI operation is already running",
          "usageOperationInProgress",
          409,
        )
      }
      if (existing.status === "settlement_pending") {
        throw new ChatbotXException(
          "This AI operation requires billing reconciliation",
          "usageSettlementPending",
          402,
        )
      }
    }

    const available = await getAvailableMicroPoints(wallet.id, tx)
    const reserved = await getReservedMicroPoints(wallet.id, tx)
    if (effectiveMode(opts.workspaceId) === "enforce" && available - reserved < requested) {
      throw new InsufficientPointsError(
        toVisiblePoints(available - reserved),
        toVisiblePoints(requested),
      )
    }

    const eventValues = {
      userId: ownerId,
      workspaceId: opts.workspaceId,
      walletId: wallet.id,
      operationId: opts.operationId,
      category: opts.category,
      provider: opts.provider ?? null,
      model: opts.model ?? null,
      rateVersion: USAGE_RATE_VERSION,
      reservedMicroPoints: requested.toString(),
      metadata: opts.metadata ?? {},
    }
    const [event] = existing
      ? await tx
          .update(billableUsageEventModel)
          .set({
            ...eventValues,
            status: "reserved",
            releasedAt: null,
            error: null,
          })
          .where(eq(billableUsageEventModel.id, existing.id))
          .returning({ id: billableUsageEventModel.id })
      : await tx
          .insert(billableUsageEventModel)
          .values(eventValues)
          .returning({ id: billableUsageEventModel.id })
    return { enabled: true, operationId: opts.operationId, eventId: event.id }
  })
}

const settleMicroPoints = async (props: {
  reservation: UsageReservation
  microPoints: bigint
  usage: Record<string, unknown>
  inputUnits?: number
  outputUnits?: number
  cachedInputUnits?: number
  reasoningUnits?: number
}) => {
  if (!props.reservation.enabled) {
    return
  }
  await db.transaction(async (tx) => {
    // Lock the event before the wallet. A retry, stale-reservation release,
    // and the original settlement can otherwise all observe `reserved` and
    // race to write different terminal states. SELECT ... FOR UPDATE makes
    // the state transition serial and the ledger debit remains in the same
    // transaction.
    const [event] = await tx
      .select()
      .from(billableUsageEventModel)
      .where(
        eq(billableUsageEventModel.operationId, props.reservation.operationId),
      )
      .for("update")
    if (!event || event.status === "settled" || event.status === "released") {
      return null
    }

    const [lockedWallet] = await tx
      .select({ id: pointWalletModel.id })
      .from(pointWalletModel)
      .where(eq(pointWalletModel.id, event.walletId))
      .for("update")
    if (!lockedWallet) {
      throw new ChatbotXException("Point wallet not found")
    }

    const available = await getAvailableMicroPoints(event.walletId, tx)
    const otherReserved = await getReservedMicroPoints(
      event.walletId,
      tx,
      event.id,
    )
    if (
      effectiveMode(event.workspaceId) === "enforce" &&
      available - otherReserved < props.microPoints
    ) {
      await tx
        .update(billableUsageEventModel)
        .set({
          status: "settlement_pending",
          settledMicroPoints: props.microPoints.toString(),
          inputUnits: props.inputUnits?.toString() ?? null,
          outputUnits: props.outputUnits?.toString() ?? null,
          cachedInputUnits: props.cachedInputUnits?.toString() ?? null,
          reasoningUnits: props.reasoningUnits?.toString() ?? null,
          usage: props.usage,
          error: "insufficient_points_after_provider_call",
        })
        .where(eq(billableUsageEventModel.id, event.id))
      return null
    }

    if (effectiveMode(event.workspaceId) === "enforce") {
      await pointWalletService.debitMicroPointsFromWallet(
        {
          userId: event.userId,
          microPoints: props.microPoints,
          idempotencyKey: `usage:${event.operationId}`,
          sourceType: "billable_usage_event",
          sourceId: event.id,
          reason: `ai_usage:${event.category}`,
        },
        tx,
      )
    }

    await tx
      .update(billableUsageEventModel)
      .set({
        status: "settled",
        settledMicroPoints: props.microPoints.toString(),
        inputUnits: props.inputUnits?.toString() ?? null,
        outputUnits: props.outputUnits?.toString() ?? null,
        cachedInputUnits: props.cachedInputUnits?.toString() ?? null,
        reasoningUnits: props.reasoningUnits?.toString() ?? null,
        usage: props.usage,
        // What the call cost us, beside what it charged the merchant. The
        // column shipped with the table and was never written, so margin was
        // unknowable: on 8 Sep 2026 all 10,608 settled events of the previous
        // 30 days carried a null here. `actualCostMicroUsd` returns null for a
        // model with no published rate rather than guessing, so an unpriced
        // call stays visibly unpriced instead of quietly skewing the figures.
        actualCostMicroUsd:
          actualCostMicroUsd(event.model, {
            inputUnits: props.inputUnits,
            outputUnits: props.outputUnits,
          })?.toString() ?? null,
        settledAt: new Date(),
        error: null,
      })
      .where(eq(billableUsageEventModel.id, event.id))
    return null
  })
}

const settleLanguage = (
  reservation: UsageReservation,
  usage: LanguageUsage,
) => {
  const webSearches =
    Number.isFinite(usage.webSearches) && (usage.webSearches ?? 0) > 0
      ? Math.ceil(usage.webSearches ?? 0)
      : 0
  const webSearchMicroPoints =
    webSearches > 0 ? unitUsageMicroPoints("web_search", webSearches) : 0n
  return settleMicroPoints({
    reservation,
    microPoints: languageUsageMicroPoints(usage),
    usage: {
      ...usage,
      // Persist the priced component, not only the unit count, so historical
      // usage remains explainable after a future rate-version change.
      webSearchMicroPoints: webSearchMicroPoints.toString(),
    },
    inputUnits: usage.inputTokens,
    outputUnits: usage.outputTokens,
    cachedInputUnits: usage.cachedInputTokens,
    reasoningUnits: usage.reasoningTokens,
  })
}

const settleUnits = (
  reservation: UsageReservation,
  category: BillableUsageCategory,
  units: number,
  usage: Record<string, unknown> = { units },
) =>
  settleMicroPoints({
    reservation,
    microPoints: unitUsageMicroPoints(category, units),
    usage,
    inputUnits: units,
  })

const release = async (reservation: UsageReservation, error?: unknown) => {
  if (!reservation.enabled) {
    return
  }
  await db
    .update(billableUsageEventModel)
    .set({
      status: "released",
      releasedAt: new Date(),
      error: error instanceof Error ? error.message.slice(0, 1000) : null,
    })
    .where(
      and(
        eq(billableUsageEventModel.operationId, reservation.operationId),
        eq(billableUsageEventModel.status, "reserved"),
      ),
    )
}

const releaseStaleReservations = async (): Promise<number> => {
  const cutoff = new Date(
    Date.now() - env.AI_POINTS_RESERVATION_TTL_MINUTES * 60 * 1000,
  )
  const released = await db
    .update(billableUsageEventModel)
    .set({
      status: "released",
      releasedAt: new Date(),
      error: "stale_reservation_timeout",
    })
    .where(
      and(
        eq(billableUsageEventModel.status, "reserved"),
        lt(billableUsageEventModel.updatedAt, cutoff),
      ),
    )
    .returning({ id: billableUsageEventModel.id })
  return released.length
}

const retryPendingSettlements = async (limit = 100): Promise<number> => {
  const pending = await db.query.billableUsageEventModel.findMany({
    where: { status: "settlement_pending" },
    orderBy: { updatedAt: "asc" },
    limit,
  })
  let settled = 0
  for (const event of pending) {
    if (!event.settledMicroPoints) {
      continue
    }
    await settleMicroPoints({
      reservation: {
        enabled: true,
        operationId: event.operationId,
        eventId: event.id,
      },
      microPoints: BigInt(event.settledMicroPoints),
      usage: (event.usage as Record<string, unknown> | null) ?? {},
      inputUnits: event.inputUnits ? Number(event.inputUnits) : undefined,
      outputUnits: event.outputUnits ? Number(event.outputUnits) : undefined,
      cachedInputUnits: event.cachedInputUnits
        ? Number(event.cachedInputUnits)
        : undefined,
      reasoningUnits: event.reasoningUnits
        ? Number(event.reasoningUnits)
        : undefined,
    })
    const refreshed = await db.query.billableUsageEventModel.findFirst({
      where: { id: event.id },
      columns: { status: true },
    })
    if (refreshed?.status === "settled") {
      settled += 1
    }
  }
  return settled
}

const getUsageSummary = async (workspaceId: string, days = 30) => {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
  const rows = await db
    .select({
      category: billableUsageEventModel.category,
      microPoints: sql<string>`coalesce(sum(${billableUsageEventModel.settledMicroPoints}), 0)`,
      operations: sql<number>`count(*)::int`,
      webSearchMicroPoints: sql<string>`coalesce(sum(coalesce((${billableUsageEventModel.usage}->>'webSearchMicroPoints')::numeric, 0)), 0)`,
      webSearches: sql<number>`coalesce(sum(coalesce((${billableUsageEventModel.usage}->>'webSearches')::int, 0)), 0)::int`,
    })
    .from(billableUsageEventModel)
    .where(
      and(
        eq(billableUsageEventModel.workspaceId, workspaceId),
        eq(billableUsageEventModel.status, "settled"),
        gte(billableUsageEventModel.createdAt, since),
      ),
    )
    .groupBy(billableUsageEventModel.category)
    .orderBy(sql`sum(${billableUsageEventModel.settledMicroPoints}) desc`)
  return rows.flatMap((row) => {
    const totalMicroPoints = BigInt(row.microPoints)
    const webSearchMicroPoints = BigInt(row.webSearchMicroPoints)
    let categoryMicroPoints = totalMicroPoints
    if (row.category === "language") {
      categoryMicroPoints =
        totalMicroPoints > webSearchMicroPoints
          ? totalMicroPoints - webSearchMicroPoints
          : 0n
    }
    const summaries = [
      {
        category: row.category,
        points: toVisiblePoints(categoryMicroPoints),
        operations: row.operations,
      },
    ]
    if (row.category === "language" && webSearchMicroPoints > 0n) {
      summaries.push({
        category: "web_search",
        points: toVisiblePoints(webSearchMicroPoints),
        operations: row.webSearches,
      })
    }
    return summaries
  })
}

/**
 * Wallet owners who ran any metered AI call in the last `days` days: the set
 * whose balance is worth watching. An idle owner cannot run out mid-reply.
 */
const listOwnersWithRecentUsage = async (days: number): Promise<string[]> => {
  const rows = await db
    .selectDistinct({ userId: billableUsageEventModel.userId })
    .from(billableUsageEventModel)
    .where(
      gte(
        billableUsageEventModel.createdAt,
        new Date(Date.now() - days * 24 * 60 * 60 * 1000),
      ),
    )
  return rows.map((row) => row.userId)
}

/** Whether points are actually debited and a short balance refuses a call. */
const isEnforced = (): boolean => effectiveMode() === "enforce"

export const usageMeteringService = {
  reserve,
  isEnforced,
  scheduledEnforcementStart,
  listOwnersWithRecentUsage,
  settleLanguage,
  settleUnits,
  release,
  releaseStaleReservations,
  retryPendingSettlements,
  getUsageSummary,
}
