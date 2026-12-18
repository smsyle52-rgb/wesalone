import { createVertex, type GoogleVertexProvider } from "@ai-sdk/google-vertex"
import { createOpenAI, type OpenAIProvider } from "@ai-sdk/openai"
import { createOpenAICompatible } from "@ai-sdk/openai-compatible"
import {
  DEFAULT_PLATFORM_AI_CAPABILITIES,
  platformAiSettingService,
} from "@chatbotx.io/business"
import type {
  PlatformAiCapabilities,
  PlatformAiCapability,
} from "@chatbotx.io/database/partials"
import type {
  EmbeddingModel,
  ImageModel,
  LanguageModel,
  LanguageModelMiddleware,
  TranscriptionModel,
} from "ai"
import { defaultSettingsMiddleware, generateText, wrapLanguageModel } from "ai"
import type { GoogleAuthOptions } from "google-auth-library"
import { env } from "../keys"
import { logger } from "../logger"

export type PlatformAzureOpenAIConfig = {
  endpoint: string
  apiKey: string
  location: string
  chatDeployment: string
  embeddingDeployment: string
}

export type PlatformAiOverride = {
  chatModel: string
  fallbackModel: string | null
  location: string
  projectId: string
  capabilities: PlatformAiCapabilities
  azureOpenAI: PlatformAzureOpenAIConfig | null
}

function getPlatformAzureOpenAIConfig(): PlatformAzureOpenAIConfig | null {
  const endpoint = env.AZURE_OPENAI_ENDPOINT
  const apiKey = env.AZURE_OPENAI_API_KEY
  const chatDeployment = env.AZURE_OPENAI_CHAT_DEPLOYMENT
  const embeddingDeployment = env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT
  if (!(endpoint && apiKey && chatDeployment && embeddingDeployment)) {
    return null
  }

  return {
    endpoint,
    apiKey,
    chatDeployment,
    embeddingDeployment,
    location: env.AZURE_OPENAI_LOCATION ?? "uaenorth",
  }
}

export type PlatformAzureFoundryChatConfig = {
  endpoint: string
  apiKey: string
  deployment: string
  model: string
  reasoningEffort?: string
}

/**
 * The optional first-choice chat model on an Azure AI Foundry resource. It is
 * addressed by its catalog model id (e.g. `muse-spark-1.3`), which is also what
 * the candidate carries, so no new candidate shape reaches queued job payloads.
 */
export function getPlatformAzureFoundryChatConfig(): PlatformAzureFoundryChatConfig | null {
  const endpoint = env.AZURE_FOUNDRY_CHAT_ENDPOINT
  const apiKey = env.AZURE_FOUNDRY_CHAT_API_KEY
  const deployment = env.AZURE_FOUNDRY_CHAT_DEPLOYMENT
  const model = env.AZURE_FOUNDRY_CHAT_MODEL
  if (!(endpoint && apiKey && deployment && model)) {
    return null
  }
  return {
    endpoint,
    apiKey,
    deployment,
    model,
    reasoningEffort: env.AZURE_FOUNDRY_CHAT_REASONING_EFFORT,
  }
}

/**
 * Every Foundry chat model in the order it should answer: the first-choice
 * model, then the optional second one hosted on the same resource.
 */
export function getPlatformAzureFoundryChatConfigs(): PlatformAzureFoundryChatConfig[] {
  const primary = getPlatformAzureFoundryChatConfig()
  if (!primary) {
    return []
  }
  const deployment = env.AZURE_FOUNDRY_CHAT_FALLBACK_DEPLOYMENT
  const model = env.AZURE_FOUNDRY_CHAT_FALLBACK_MODEL
  if (!(deployment && model) || model === primary.model) {
    return [primary]
  }
  return [
    primary,
    {
      endpoint: env.AZURE_FOUNDRY_CHAT_FALLBACK_ENDPOINT ?? primary.endpoint,
      apiKey: env.AZURE_FOUNDRY_CHAT_FALLBACK_API_KEY ?? primary.apiKey,
      deployment,
      model,
      reasoningEffort: env.AZURE_FOUNDRY_CHAT_FALLBACK_REASONING_EFFORT,
    },
  ]
}

const WORKSPACE_ID = /^\d+$/

/**
 * Reserved `PLATFORM_AI_WORKSPACE_CHAT_MODELS` value: that workspace's replies
 * start on platform Vertex (the admin chat model), with the Foundry models
 * behind it as fallbacks — `vertexFirst` for one workspace only.
 */
export const PLATFORM_WORKSPACE_VERTEX_FIRST = "vertex"

let workspaceChatModelsCache: { raw: string; map: Map<string, string> } | null =
  null

/**
 * Wesal One: the per-workspace first-choice Foundry models from
 * `PLATFORM_AI_WORKSPACE_CHAT_MODELS` (`workspaceId:modelId,…`). Malformed
 * pairs are skipped so a typo never takes replies down.
 */
export function getPlatformWorkspaceChatModels(): Map<string, string> {
  const raw = env.PLATFORM_AI_WORKSPACE_CHAT_MODELS ?? ""
  if (workspaceChatModelsCache?.raw === raw) {
    return workspaceChatModelsCache.map
  }
  const map = new Map<string, string>()
  for (const pair of raw.split(",")) {
    const separator = pair.indexOf(":")
    const workspaceId = pair.slice(0, separator).trim()
    const model = pair.slice(separator + 1).trim()
    if (separator > 0 && WORKSPACE_ID.test(workspaceId) && model) {
      map.set(workspaceId, model)
    }
  }
  workspaceChatModelsCache = { raw, map }
  return map
}

/**
 * The Foundry config that serves `modelId`: one of the platform-wide models,
 * or a per-workspace model served by the first-choice endpoint/deployment.
 */
export function findPlatformAzureFoundryChatConfig(
  modelId: string,
): PlatformAzureFoundryChatConfig | null {
  const configs = getPlatformAzureFoundryChatConfigs()
  const platform = configs.find((config) => config.model === modelId)
  if (platform) {
    return platform
  }
  const primary = configs[0]
  if (
    primary &&
    modelId !== PLATFORM_WORKSPACE_VERTEX_FIRST &&
    [...getPlatformWorkspaceChatModels().values()].includes(modelId)
  ) {
    return { ...primary, model: modelId }
  }
  return null
}

export function isPlatformAzureFoundryChatModel(modelId: string): boolean {
  return findPlatformAzureFoundryChatConfig(modelId) !== null
}

/**
 * Build the external-account configuration for Google Workload Identity
 * Federation. Azure Container Apps supplies the endpoint and header for the
 * assigned managed identity at runtime; no Google service-account key or
 * access token is persisted in the application, database, or Key Vault.
 */
function getWifAudience(): string | null {
  const wifProjectNumber = env.VERTEX_AI_WIF_PROJECT_NUMBER
  const wifPoolId = env.VERTEX_AI_WIF_POOL_ID
  const wifProviderId = env.VERTEX_AI_WIF_PROVIDER_ID

  if (!(wifProjectNumber && wifPoolId && wifProviderId)) {
    return null
  }

  return `//iam.googleapis.com/projects/${wifProjectNumber}/locations/global/workloadIdentityPools/${wifPoolId}/providers/${wifProviderId}`
}

/**
 * AWS EC2 variant of the federation below. The instance profile's own IAM role
 * is the subject token source (signed GetCallerIdentity), so — exactly like the
 * Azure managed identity — no Google service-account key exists to leak. The
 * instance metadata service is reached over the link-local address; IMDSv2 is
 * handled by `imdsv2_session_token_url`.
 */
function getAwsGoogleAuthOptions(projectId: string): GoogleAuthOptions | null {
  const audience = getWifAudience()
  const region = env.AWS_REGION

  if (!(audience && region)) {
    return null
  }

  const metadata = "http://169.254.169.254"

  return {
    projectId,
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
    credentials: {
      type: "external_account",
      audience,
      subject_token_type: "urn:ietf:params:aws:token-type:aws4_request",
      token_url: "https://sts.googleapis.com/v1/token",
      credential_source: {
        environment_id: "aws1",
        region_url: `${metadata}/latest/meta-data/placement/availability-zone`,
        url: `${metadata}/latest/meta-data/iam/security-credentials`,
        regional_cred_verification_url: `https://sts.${region}.amazonaws.com?Action=GetCallerIdentity&Version=2011-06-15`,
        imdsv2_session_token_url: `${metadata}/latest/api/token`,
      },
    },
  }
}

export function getVertexGoogleAuthOptions(
  projectId: string,
): GoogleAuthOptions | null {
  if (env.VERTEX_AI_WIF_SOURCE === "aws") {
    return getAwsGoogleAuthOptions(projectId)
  }
  // Wesal: running inside Google Cloud, the VM's service account (or
  // GOOGLE_APPLICATION_CREDENTIALS) authenticates directly.
  if (env.VERTEX_AI_WIF_SOURCE === "adc") {
    return {
      projectId,
      scopes: ["https://www.googleapis.com/auth/cloud-platform"],
    }
  }

  const identityEndpoint = env.IDENTITY_ENDPOINT
  const identityHeader = env.IDENTITY_HEADER
  const managedIdentityClientId = env.AZURE_MANAGED_IDENTITY_CLIENT_ID
  const azureAudience = env.VERTEX_AI_AZURE_AUDIENCE
  const wifProjectNumber = env.VERTEX_AI_WIF_PROJECT_NUMBER
  const wifPoolId = env.VERTEX_AI_WIF_POOL_ID
  const wifProviderId = env.VERTEX_AI_WIF_PROVIDER_ID

  if (
    !(
      identityEndpoint &&
      identityHeader &&
      managedIdentityClientId &&
      azureAudience &&
      wifProjectNumber &&
      wifPoolId &&
      wifProviderId
    )
  ) {
    return null
  }

  const subjectTokenUrl = new URL(identityEndpoint)
  subjectTokenUrl.searchParams.set("api-version", "2019-08-01")
  subjectTokenUrl.searchParams.set("resource", azureAudience)
  subjectTokenUrl.searchParams.set("client_id", managedIdentityClientId)

  return {
    projectId,
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
    credentials: {
      type: "external_account",
      audience: `//iam.googleapis.com/projects/${wifProjectNumber}/locations/global/workloadIdentityPools/${wifPoolId}/providers/${wifProviderId}`,
      subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
      token_url: "https://sts.googleapis.com/v1/token",
      credential_source: {
        url: subjectTokenUrl.toString(),
        headers: { "X-IDENTITY-HEADER": identityHeader },
        format: { type: "json", subject_token_field_name: "access_token" },
      },
    },
  }
}

/**
 * Resolves the platform-wide Vertex override. Any WIF/configuration failure is
 * fail-closed: the platform override is ignored and the original per-agent
 * provider chain stays available. Azure OpenAI is carried as a synthetic last
 * candidate only when its existing deployment configuration is complete.
 */
export async function getActivePlatformAiOverride(): Promise<PlatformAiOverride | null> {
  let active: Awaited<ReturnType<typeof platformAiSettingService.getActive>>
  try {
    active = await platformAiSettingService.getActive()
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error) },
      "[platform-ai] Failed to read the platform Vertex setting — falling back to each agent's own configured provider",
    )
    return null
  }

  if (!active) {
    return null
  }

  const projectId = env.VERTEX_AI_PROJECT_ID
  if (!projectId) {
    logger.error(
      "[platform-ai] Vertex is enabled in platform settings but VERTEX_AI_PROJECT_ID is not configured — falling back to each agent's own configured provider",
    )
    return null
  }

  if (!getVertexGoogleAuthOptions(projectId)) {
    logger.error(
      "[platform-ai] Vertex is enabled but the Azure Workload Identity Federation configuration is incomplete — falling back to each agent's own configured provider",
    )
    return null
  }

  return {
    chatModel: active.chatModel,
    fallbackModel: active.fallbackModel,
    location: env.VERTEX_AI_LOCATION ?? active.location,
    projectId,
    capabilities: active.capabilities ?? DEFAULT_PLATFORM_AI_CAPABILITIES,
    azureOpenAI: getPlatformAzureOpenAIConfig(),
  }
}

export type PlatformAiCapabilityName = keyof PlatformAiCapabilities

export type ResolvedPlatformVertexCapability = PlatformAiCapability & {
  provider: "vertex"
  projectId: string
  location: string
}

export type ResolvedPlatformAzureOpenAICapability = PlatformAiCapability & {
  provider: "azureOpenAI"
  endpoint: string
  apiKey: string
  location: string
}

export type ResolvedPlatformAiCapability =
  | ResolvedPlatformVertexCapability
  | ResolvedPlatformAzureOpenAICapability

/** Resolve one independently configurable platform capability. */
export async function getActivePlatformAiCapability(
  name: PlatformAiCapabilityName,
): Promise<ResolvedPlatformAiCapability | null> {
  const override = await getActivePlatformAiOverride()
  if (!override) {
    return null
  }

  // Do not move existing vectors to Gemini. The Azure deployment remains the
  // sole platform embedding path and preserves the existing 1536 dimensions.
  if (name === "embedding") {
    if (!override.azureOpenAI) {
      return null
    }
    return {
      provider: "azureOpenAI",
      model: override.azureOpenAI.embeddingDeployment,
      location: override.azureOpenAI.location,
      endpoint: override.azureOpenAI.endpoint,
      apiKey: override.azureOpenAI.apiKey,
    }
  }

  const capability =
    override.capabilities[name] ?? DEFAULT_PLATFORM_AI_CAPABILITIES[name]
  if (capability.provider === "workspace" || capability.provider === "local") {
    return null
  }

  if (
    capability.provider === "vertex" ||
    capability.provider === "googleCloud"
  ) {
    return {
      ...capability,
      provider: "vertex",
      projectId: override.projectId,
      location:
        capability.location ?? env.VERTEX_AI_LOCATION ?? override.location,
    }
  }

  if (capability.provider === "azureOpenAI" && override.azureOpenAI) {
    return {
      ...capability,
      provider: "azureOpenAI",
      endpoint: override.azureOpenAI.endpoint,
      apiKey: override.azureOpenAI.apiKey,
      location:
        capability.location ??
        env.AZURE_OPENAI_LOCATION ??
        override.azureOpenAI.location,
    }
  }

  return null
}

export function getPlatformAzureOpenAIProvider(
  override: Pick<PlatformAzureOpenAIConfig, "endpoint" | "apiKey">,
): OpenAIProvider {
  return createOpenAI({
    baseURL: new URL("openai/v1", override.endpoint).toString(),
    apiKey: override.apiKey,
    headers: { "api-key": override.apiKey },
    name: "azure-openai",
  })
}

export function getPlatformVertexProvider(
  override: Pick<PlatformAiOverride, "location" | "projectId">,
): GoogleVertexProvider {
  const googleAuthOptions = getVertexGoogleAuthOptions(override.projectId)
  if (!googleAuthOptions) {
    throw new Error("Azure Workload Identity Federation is not configured")
  }

  return createVertex({
    project: override.projectId,
    location: override.location,
    googleAuthOptions,
  })
}

/** Width of the pgvector columns (AIEmbedding, AIConversationEmbedding). */
const PLATFORM_EMBEDDING_DIMENSIONS = 1536

/**
 * Vertex embeddings, used instead of Azure OpenAI when
 * VERTEX_AI_EMBEDDING_MODEL is set. gemini-embedding-001 is asked for the same
 * 1536 dimensions the columns already hold, so switching needs no migration —
 * only a re-embed of the stored chunks, because the two providers' vector
 * spaces are not comparable.
 */
function getPlatformVertexEmbeddingModel(): EmbeddingModel | null {
  const modelId = env.VERTEX_AI_EMBEDDING_MODEL
  const projectId = env.VERTEX_AI_PROJECT_ID
  if (!(modelId && projectId)) {
    return null
  }
  const googleAuthOptions = getVertexGoogleAuthOptions(projectId)
  if (!googleAuthOptions) {
    return null
  }

  return createVertex({
    project: projectId,
    location: env.VERTEX_AI_EMBEDDING_LOCATION ?? "europe-west4",
    googleAuthOptions,
  }).embeddingModel(modelId)
}

/** Azure embeddings keep the existing pgvector columns at 1536 dimensions. */
export async function getPlatformEmbeddingModel(): Promise<EmbeddingModel | null> {
  const vertexModel = getPlatformVertexEmbeddingModel()
  if (vertexModel) {
    return vertexModel
  }

  const capability = await getActivePlatformAiCapability("embedding")
  if (capability?.provider !== "azureOpenAI") {
    return null
  }
  return getPlatformAzureOpenAIProvider(capability).embeddingModel(
    capability.model,
  )
}

export async function getPlatformEmbeddingProviderOptions(
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY",
): Promise<Record<string, Record<string, string | number>> | undefined> {
  if (getPlatformVertexEmbeddingModel()) {
    return {
      vertex: {
        outputDimensionality: PLATFORM_EMBEDDING_DIMENSIONS,
        taskType,
      },
    }
  }

  const capability = await getActivePlatformAiCapability("embedding")
  if (capability?.provider !== "azureOpenAI") {
    return
  }

  return { openai: { dimensions: PLATFORM_EMBEDDING_DIMENSIONS } }
}

export type PlatformAiEnvStatus = {
  hasVertexProjectId: boolean
  hasVertexLocationOverride: boolean
  hasWorkloadIdentityFederation: boolean
  hasAzureOpenAIFallback: boolean
}

/** Presence-only check; no endpoint, identifier, header, or secret is returned. */
export function getPlatformAiEnvStatus(): PlatformAiEnvStatus {
  return {
    hasVertexProjectId: !!env.VERTEX_AI_PROJECT_ID,
    hasVertexLocationOverride: !!env.VERTEX_AI_LOCATION,
    hasWorkloadIdentityFederation: !!getVertexGoogleAuthOptions(
      env.VERTEX_AI_PROJECT_ID ?? "unconfigured-project",
    ),
    hasAzureOpenAIFallback: !!getPlatformAzureOpenAIConfig(),
  }
}

export type PlatformVertexModelCandidate = {
  readonly platformVertex: true
  readonly model: string
}

export type PlatformAzureOpenAIModelCandidate = {
  readonly platformAzureOpenAI: true
  readonly model: string
}

export type PlatformModelCandidate =
  | PlatformVertexModelCandidate
  | PlatformAzureOpenAIModelCandidate

export function isPlatformVertexModelCandidate(
  value: unknown,
): value is PlatformVertexModelCandidate {
  return (
    !!value &&
    typeof value === "object" &&
    (value as { platformVertex?: unknown }).platformVertex === true
  )
}

export function isPlatformAzureOpenAIModelCandidate(
  value: unknown,
): value is PlatformAzureOpenAIModelCandidate {
  return (
    !!value &&
    typeof value === "object" &&
    (value as { platformAzureOpenAI?: unknown }).platformAzureOpenAI === true
  )
}

/**
 * The chat candidate order is Vertex primary, optional allowlisted Vertex
 * fallback, then Azure OpenAI. The final Azure candidate is injected in memory
 * only; no agent model list or database record is changed.
 */
export function buildPlatformOverrideCandidates(
  override: PlatformAiOverride,
  workspaceId?: string,
): PlatformModelCandidate[] {
  const candidates: PlatformModelCandidate[] = [
    { platformVertex: true, model: override.chatModel },
  ]
  if (override.fallbackModel?.startsWith("gemini-")) {
    candidates.push({ platformVertex: true, model: override.fallbackModel })
  }
  if (override.azureOpenAI) {
    const azureCandidate: PlatformModelCandidate = {
      platformAzureOpenAI: true,
      model: override.azureOpenAI.chatDeployment,
    }
    const azureLast =
      env.PLATFORM_AI_CHAT_PRIMARY !== "azureOpenAI" &&
      env.PLATFORM_AI_AZURE_CHAT_FALLBACK !== "off"
    if (env.PLATFORM_AI_CHAT_PRIMARY === "azureOpenAI") {
      candidates.unshift(azureCandidate)
    } else if (azureLast) {
      candidates.push(azureCandidate)
    }
    // The Foundry model answers first; every candidate above stays behind it
    // as the fallback for when its (small) quota is used up.
    // A workspace's own model (PLATFORM_AI_WORKSPACE_CHAT_MODELS) heads the
    // Foundry group; the platform-wide models stay behind it as fallbacks.
    const platformModels = getPlatformAzureFoundryChatConfigs().map(
      (config) => config.model,
    )
    const workspaceChoice =
      workspaceId && platformModels.length > 0
        ? getPlatformWorkspaceChatModels().get(workspaceId)
        : undefined
    const workspaceVertexFirst =
      workspaceChoice === PLATFORM_WORKSPACE_VERTEX_FIRST
    const workspaceModel = workspaceVertexFirst ? undefined : workspaceChoice
    const foundryModels = workspaceModel
      ? [
          workspaceModel,
          ...platformModels.filter((model) => model !== workspaceModel),
        ]
      : platformModels
    const foundryCandidates = foundryModels.map(
      (model): PlatformModelCandidate => ({
        platformAzureOpenAI: true,
        model,
      }),
    )
    if (
      env.PLATFORM_AI_CHAT_PRIMARY === "vertexFirst" ||
      workspaceVertexFirst
    ) {
      // Vertex answers first; the Foundry models sit between it and the Azure
      // OpenAI deployment (or close the chain when that one is switched off).
      if (azureLast) {
        candidates.splice(-1, 0, ...foundryCandidates)
      } else {
        candidates.push(...foundryCandidates)
      }
    } else {
      candidates.unshift(...foundryCandidates)
    }
  }
  return candidates
}

/**
 * Wesal One: a language-model capability served by the OpenAI-compatible
 * proxy (`openaiCompatible`). Returns `undefined` when the capability uses
 * another provider, and `null` when the proxy is not configured so the caller
 * falls back to the agent's own model. `fallbackModel`, when set, answers on
 * the same endpoint if the primary model fails.
 */
async function getPlatformProxyLanguageModel(
  name: PlatformAiCapabilityName,
): Promise<LanguageModel | null | undefined> {
  const override = await getActivePlatformAiOverride()
  const capability = override?.capabilities[name]
  if (capability?.provider !== "openaiCompatible") {
    return
  }
  const baseURL = env.PLATFORM_AI_PROXY_BASE_URL
  const apiKey = env.PLATFORM_AI_PROXY_API_KEY
  if (!(baseURL && apiKey)) {
    logger.error(
      { capability: name },
      "[platform-ai] openaiCompatible capability selected but PLATFORM_AI_PROXY_BASE_URL / PLATFORM_AI_PROXY_API_KEY are not set",
    )
    return null
  }

  const provider = createOpenAICompatible({
    name: "platform-proxy",
    baseURL,
    apiKey,
  })
  const primary = provider(capability.model)
  const fallbackModelId = capability.fallbackModel
  if (!fallbackModelId || fallbackModelId === capability.model) {
    return primary
  }

  const fallback = provider(fallbackModelId)
  const logFallback = (error: unknown) =>
    logger.warn(
      {
        capability: name,
        model: capability.model,
        fallbackModel: fallbackModelId,
        error: error instanceof Error ? error.message : String(error),
      },
      "[platform-ai] proxy model failed, retrying with fallback model",
    )
  return wrapLanguageModel({
    model: primary,
    middleware: {
      specificationVersion: "v3",
      wrapGenerate: async ({ doGenerate, params }) => {
        try {
          return await doGenerate()
        } catch (error) {
          if (params.abortSignal?.aborted) {
            throw error
          }
          logFallback(error)
          return fallback.doGenerate(params)
        }
      },
      wrapStream: async ({ doStream, params }) => {
        try {
          return await doStream()
        } catch (error) {
          if (params.abortSignal?.aborted) {
            throw error
          }
          logFallback(error)
          return fallback.doStream(params)
        }
      },
    },
  })
}

export async function getPlatformCapabilityLanguageModel(
  name: "extraction" | "summarization" | "vision" | "webSearch",
): Promise<LanguageModel | null> {
  const proxyModel = await getPlatformProxyLanguageModel(name)
  if (proxyModel !== undefined) {
    return proxyModel
  }
  const capability = await getActivePlatformAiCapability(name)
  if (!capability) {
    return null
  }
  if (capability.provider === "vertex") {
    return withPlatformThinking(
      getPlatformVertexProvider(capability)(capability.model),
      capability.model,
    )
  }
  // Through the chat helper so a reasoning deployment gets the configured
  // effort instead of the model's slower default.
  return getPlatformAzureOpenAIChatModel(capability.model, capability)
}

export type NamedPlatformLanguageModel = { id: string; model: LanguageModel }

/**
 * Wesal: the platform's Vertex chat models (the PlatformAiSetting chat model
 * and its fallback), used behind a proxy capability. Empty when Vertex is not
 * configured, so a proxy-only setup keeps working as before.
 */
async function getPlatformVertexBackupChain(): Promise<
  NamedPlatformLanguageModel[]
> {
  const override = await getActivePlatformAiOverride()
  if (!override) {
    return []
  }
  try {
    const vertex = getPlatformVertexProvider(override)
    const ids = [override.chatModel, override.fallbackModel].filter(
      (id, index, all): id is string =>
        Boolean(id) &&
        id?.startsWith("gemini-") === true &&
        all.indexOf(id) === index,
    )
    return ids.map((id) => ({
      id: `vertex:${id}`,
      model: withPlatformThinking(vertex(id), id),
    }))
  } catch (error) {
    logger.warn(
      { err: error },
      "[platform-ai] Vertex backup unavailable behind the proxy capability",
    )
    return []
  }
}

/**
 * Wesal: the models a capability should try, in order. A Vertex capability
 * used to stop at its first model, so one capacity error left the agent
 * without the image it was sent. It now lists the capability's own fallback
 * model, then the platform chat models (the proxy), so the caller can move on
 * when one throws. An openaiCompatible (proxy) capability is followed by the
 * platform's Vertex chat models, so a proxy outage still gets an answer.
 * Any other provider gives its single model, as before.
 */
export async function getPlatformCapabilityLanguageModelChain(
  name: "extraction" | "summarization" | "vision" | "webSearch",
): Promise<NamedPlatformLanguageModel[]> {
  const proxyModel = await getPlatformProxyLanguageModel(name)
  if (proxyModel !== undefined) {
    const chain: NamedPlatformLanguageModel[] = proxyModel
      ? [{ id: `proxy:${name}`, model: proxyModel }]
      : []
    return [...chain, ...(await getPlatformVertexBackupChain())]
  }
  const capability = await getActivePlatformAiCapability(name)
  if (!capability) {
    return []
  }
  if (capability.provider !== "vertex") {
    return [
      {
        id: capability.model,
        model: getPlatformAzureOpenAIChatModel(capability.model, capability),
      },
    ]
  }
  const vertex = getPlatformVertexProvider(capability)
  const vertexModel = (modelId: string): NamedPlatformLanguageModel => ({
    id: modelId,
    model: withPlatformThinking(vertex(modelId), modelId),
  })
  const chain = [vertexModel(capability.model)]
  if (
    capability.fallbackModel &&
    capability.fallbackModel !== capability.model
  ) {
    chain.push(vertexModel(capability.fallbackModel))
  }
  for (const config of getPlatformAzureFoundryChatConfigs()) {
    chain.push({
      id: config.model,
      model: getPlatformAzureFoundryChatModel(config),
    })
  }
  return chain
}

export async function getPlatformCapabilityImageModel(
  name: "imageEditing" | "imageGeneration",
): Promise<ImageModel | null> {
  const capability = await getActivePlatformAiCapability(name)
  if (!capability) {
    return null
  }
  if (capability.provider === "vertex") {
    return getPlatformVertexProvider(capability).image(capability.model)
  }
  return getPlatformAzureOpenAIProvider(capability).image(capability.model)
}

export async function getPlatformTranscriptionModel(): Promise<{
  model: TranscriptionModel
  modelId: string
  region: string
} | null> {
  const capability = await getActivePlatformAiCapability("speechToText")
  if (!capability) {
    return null
  }
  if (capability.provider === "vertex") {
    return {
      model: getPlatformVertexProvider(capability).transcription(
        capability.model,
      ),
      modelId: capability.model,
      region: capability.location,
    }
  }
  // The stronger transcription models are not offered in every region, so the
  // speech deployment may sit on a different resource than the chat one.
  const sttEndpoint = env.AZURE_OPENAI_STT_ENDPOINT
  const sttApiKey = env.AZURE_OPENAI_STT_API_KEY
  const resource =
    sttEndpoint && sttApiKey
      ? { endpoint: sttEndpoint, apiKey: sttApiKey }
      : capability
  return {
    model: getPlatformAzureOpenAITranscriptionProvider(
      resource,
      capability.model,
    ).transcription(capability.model),
    modelId: capability.model,
    region: capability.location,
  }
}

/** API version of Azure's deployment-scoped audio endpoint. */
const AZURE_OPENAI_AUDIO_API_VERSION = "2024-06-01"
/** API version of Azure's deployment-scoped chat completions endpoint. */
const AZURE_FOUNDRY_CHAT_API_VERSION = "2024-10-21"

/**
 * Non-OpenAI Foundry models are not served on the `/openai/v1` Responses
 * surface (measured 2 Oct 2026 with muse-spark-1.3: 400 on Responses, and
 * `/openai/v1/chat/completions` cannot resolve the deployment). They answer —
 * tool calls and streaming included — only on the deployment-scoped Chat
 * Completions path, with the catalog model id in the request body.
 */
type FoundryPrompt = Parameters<
  NonNullable<LanguageModelMiddleware["transformParams"]>
>[0]["params"]["prompt"]

/**
 * Collapse runs of assistant turns into one. Muse Spark rejects a request in
 * which two assistant messages follow each other (400 `invalid_end_turn.
 * same_role_assistant`, seen on the first production conversation), and stored
 * histories do contain such runs — a reply recorded twice, or two replies sent
 * before the customer answered. An exact repeat is dropped; anything else is
 * joined so no reply text is lost.
 */
export function mergeConsecutiveAssistantMessages(
  prompt: FoundryPrompt,
): FoundryPrompt {
  const merged: FoundryPrompt = []
  for (const message of prompt) {
    const previous = merged.at(-1)
    if (message.role !== "assistant" || previous?.role !== "assistant") {
      merged.push(message)
      continue
    }
    if (JSON.stringify(previous.content) === JSON.stringify(message.content)) {
      continue
    }
    merged[merged.length - 1] = {
      ...previous,
      content: [
        ...previous.content,
        { type: "text", text: "\n" },
        ...message.content,
      ],
    }
  }
  return merged
}

/**
 * Add `reasoning_effort` to the request body. Set on the wire rather than via
 * provider options because the SDK only forwards that option for model ids it
 * recognises as OpenAI reasoning models.
 */
export function withFoundryReasoningEffort(
  init: RequestInit | undefined,
  config: Pick<PlatformAzureFoundryChatConfig, "reasoningEffort">,
): RequestInit | undefined {
  if (!(config.reasoningEffort && typeof init?.body === "string")) {
    return init
  }
  try {
    const body = JSON.parse(init.body) as Record<string, unknown>
    if (body.reasoning_effort !== undefined) {
      return init
    }
    return {
      ...init,
      body: JSON.stringify({
        ...body,
        reasoning_effort: config.reasoningEffort,
      }),
    }
  } catch {
    return init
  }
}

type FoundryStreamPart = { type: string }

/**
 * Hold back a step's text until it is known whether the step calls a tool, and
 * drop it if it does. Muse Spark narrates before each tool call ("one moment,
 * let me check the menu…"); the reply pipeline streams every step's text to
 * the customer, so those asides arrived glued to the real answer. Text of the
 * final, tool-free step passes through unchanged.
 */
export function dropToolStepText<
  T extends FoundryStreamPart,
>(): TransformStream<T, T> {
  let held: T[] = []
  let callsTool = false
  return new TransformStream<T, T>({
    transform(part, controller) {
      if (part.type.startsWith("text-")) {
        if (!callsTool) {
          held.push(part)
        }
        return
      }
      if (part.type === "tool-call" || part.type.startsWith("tool-input")) {
        callsTool = true
        held = []
      } else if (part.type === "finish") {
        for (const text of held) {
          controller.enqueue(text)
        }
        held = []
      }
      controller.enqueue(part)
    },
    flush(controller) {
      for (const text of held) {
        controller.enqueue(text)
      }
    },
  })
}

function getPlatformAzureFoundryChatModel(
  config: PlatformAzureFoundryChatConfig,
): LanguageModel {
  const model = createOpenAI({
    baseURL: new URL(
      `openai/deployments/${encodeURIComponent(config.deployment)}`,
      config.endpoint,
    ).toString(),
    apiKey: config.apiKey,
    headers: { "api-key": config.apiKey },
    name: "azure-openai",
    fetch: (input, init) => {
      const url = new URL(
        typeof input === "string" || input instanceof URL
          ? input.toString()
          : input.url,
      )
      url.searchParams.set("api-version", AZURE_FOUNDRY_CHAT_API_VERSION)
      return fetch(url, withFoundryReasoningEffort(init, config))
    },
  }).chat(config.model)

  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: "v3",
      transformParams: async ({ params }) => ({
        ...params,
        prompt: mergeConsecutiveAssistantMessages(params.prompt),
      }),
      wrapStream: async ({ doStream }) => {
        const { stream, ...rest } = await doStream()
        return { stream: stream.pipeThrough(dropToolStepText()), ...rest }
      },
    },
  })
}

/**
 * Azure serves Whisper only on the deployment-scoped path
 * (`/openai/deployments/<name>/audio/transcriptions?api-version=…`); the
 * `/openai/v1` surface the chat provider uses answers DeploymentNotFound for
 * it (measured 2 Oct 2026). So transcription gets its own base URL, and the
 * mandatory `api-version` is added to each request.
 */
function getPlatformAzureOpenAITranscriptionProvider(
  override: Pick<PlatformAzureOpenAIConfig, "endpoint" | "apiKey">,
  deployment: string,
): OpenAIProvider {
  return createOpenAI({
    baseURL: new URL(
      `openai/deployments/${encodeURIComponent(deployment)}`,
      override.endpoint,
    ).toString(),
    apiKey: override.apiKey,
    headers: { "api-key": override.apiKey },
    name: "azure-openai",
    fetch: (input, init) => {
      const url = new URL(
        typeof input === "string" || input instanceof URL
          ? input.toString()
          : input.url,
      )
      url.searchParams.set("api-version", AZURE_OPENAI_AUDIO_API_VERSION)
      return fetch(url, init)
    },
  })
}

/**
 * Narrowed to the Vertex branch deliberately: the runtime check below already
 * guarantees it, and callers need `projectId` off the result to build the
 * Workload Identity Federation credential. Returning the wider union hid that
 * field behind a type error and left the caller authenticating with nothing.
 */
export async function getPlatformTextToSpeechConfig(): Promise<ResolvedPlatformVertexCapability | null> {
  const capability = await getActivePlatformAiCapability("textToSpeech")
  return capability?.provider === "vertex" ? capability : null
}

const GEMINI_THINKING_LEVEL_MODEL = /^gemini-3/

/**
 * Applies the platform's default Gemini thinking level to a Vertex language
 * model. Default (dynamic) thinking made even trivial customer replies take
 * 24–45s at peak and hit the 60s step timeout; measured 2026-09-23 on the
 * production project with five realistic Arabic store prompts, gemini-3.7-flash
 * at `low` answered in a 4.7s median (8.2s max) with no 429s. Only Gemini 3.x
 * accepts `thinkingLevel`, so older models are returned untouched, and a
 * per-call `providerOptions` still overrides this default.
 */
function withPlatformThinking(
  model: ReturnType<GoogleVertexProvider>,
  modelId: string,
): LanguageModel {
  const level = env.VERTEX_AI_THINKING_LEVEL ?? "low"
  if (level === "default" || !GEMINI_THINKING_LEVEL_MODEL.test(modelId)) {
    return model
  }

  return wrapLanguageModel({
    model,
    middleware: defaultSettingsMiddleware({
      settings: {
        providerOptions: {
          vertex: { thinkingConfig: { thinkingLevel: level } },
        },
      },
    }),
  })
}

export function getPlatformVertexChatModel(
  modelId: string,
  override: Pick<PlatformAiOverride, "location" | "projectId">,
): LanguageModel {
  return withPlatformThinking(
    getPlatformVertexProvider(override)(modelId),
    modelId,
  )
}

export function getPlatformAzureOpenAIChatModel(
  modelId: string,
  override: Pick<PlatformAzureOpenAIConfig, "endpoint" | "apiKey">,
): LanguageModel {
  const foundry = findPlatformAzureFoundryChatConfig(modelId)
  if (foundry) {
    return getPlatformAzureFoundryChatModel(foundry)
  }
  const model = getPlatformAzureOpenAIProvider(override)(modelId)
  const reasoningEffort = env.AZURE_OPENAI_CHAT_REASONING_EFFORT
  // Only the platform chat deployment is the reasoning model; capability
  // deployments resolved through this helper keep their own defaults.
  if (!reasoningEffort || modelId !== env.AZURE_OPENAI_CHAT_DEPLOYMENT) {
    return model
  }
  return wrapLanguageModel({
    model,
    middleware: defaultSettingsMiddleware({
      settings: { providerOptions: { openai: { reasoningEffort } } },
    }),
  })
}

/** A bounded inference probe used by the super-admin validation action. */
export async function probePlatformVertexChatModel(props: {
  location: string
  modelId: string
}): Promise<void> {
  const override = await getActivePlatformAiOverride()
  if (!override) {
    throw new Error("Vertex platform override is not configured")
  }

  await generateText({
    model: getPlatformVertexProvider({
      projectId: override.projectId,
      location: props.location,
    })(props.modelId),
    prompt: "Reply with OK.",
    maxOutputTokens: 4,
    temperature: 0,
    timeout: { totalMs: 20_000 },
  })
}

export async function probePlatformAzureOpenAIFallback(): Promise<void> {
  const override = await getActivePlatformAiOverride()
  if (!override?.azureOpenAI) {
    throw new Error("Azure OpenAI fallback is not configured")
  }

  await generateText({
    model: getPlatformAzureOpenAIChatModel(
      override.azureOpenAI.chatDeployment,
      override.azureOpenAI,
    ),
    prompt: "Reply with OK.",
    maxOutputTokens: 4,
    temperature: 0,
    timeout: { totalMs: 20_000 },
  })
}

export {
  DEFAULT_PLATFORM_AI_CHAT_MODEL,
  DEFAULT_PLATFORM_AI_EMBEDDING_MODEL,
} from "@chatbotx.io/business"
