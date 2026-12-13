"use server"

import { flowService } from "@chatbotx.io/business"
import { getTranslations } from "next-intl/server"
import {
  type WorkspaceIdRequestParams,
  workspaceIdrequestParams,
} from "@/features/common/schema"
import { workspaceFlowsActionClient } from "@/lib/safe-action"
import { type CreateFlowSchema, createFlowSchema } from "../schema/action"

export const createFlowAction = workspaceFlowsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(createFlowSchema)
  .action(
    async ({
      bindArgsParsedInputs: [workspaceId],
      parsedInput,
    }: {
      bindArgsParsedInputs: WorkspaceIdRequestParams
      parsedInput: CreateFlowSchema
    }) => {
      const t = await getTranslations()
      return await flowService.createDraft({
        workspaceId,
        data: parsedInput,
        startNodeName: `${t("actions.sendMessage")} #1`,
      })
    },
  )
