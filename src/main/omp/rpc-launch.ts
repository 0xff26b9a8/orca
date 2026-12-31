import { homedir } from 'node:os'
import { isAbsolute } from 'node:path'
import { SESSION_FILE_ID_LAYOUTS } from '../native-chat/transcript-discovery/session-file-id-layouts'
import type { AgentSessionProviderHandleLink } from '#shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import {
  assertStructuredAgentResolutionCurrent,
  resolveAgainAfterRefreshOnMissingProgram,
  resolveStructuredAgentCommand,
  type StructuredAgentCommand,
  type StructuredAgentCommandSettings,
  type StructuredAgentResolutionOperation
} from '../native-chat/agent-launch/structured-agent-command-resolution'
import {
  piRpcProviderLink,
  readPiSessionHeader,
  samePiDirectory
} from '../pi/rpc/launch/rpc-launch-resolution'
import {
  buildPiRpcLaunch,
  withoutPiCallerEnv,
  type PiRpcLaunchOptions
} from '../pi/rpc/launch/rpc-launch'
import { resolveOmpSessionsDir } from '../ai-vault/scanners/omp/omp-session-root'
import { findOmpSessionByCwd } from './omp-session-cwd-lookup'
import { parsePiModelOptionId } from '../pi/rpc/options/rpc-model-options'
import type { StructuredAgentSessionAcquireInput } from '../native-chat/agent-session-wire/providers/structured-agent-session-adapter'

export const OMP_RPC_MINIMUM_VERSIONS = ['18.4.5'] as const

export function resolveOmpRpcCommand(
  env: Readonly<Record<string, string>>,
  settings: StructuredAgentCommandSettings = {}
): StructuredAgentCommand {
  return resolveStructuredAgentCommand('omp', settings, {
    pathEnv: env.PATH ?? env.Path ?? null,
    homePath: env.HOME ?? env.USERPROFILE
  })
}

export function resolveOmpRpcInvocation(input: {
  accountDir: string
  environment: () => Promise<Record<string, string>>
  settings: StructuredAgentCommandSettings
  cwd: string
  refreshAfterMiss?: (askedAt: number) => Promise<void>
  operation?: StructuredAgentResolutionOperation
}): Promise<StructuredAgentCommand & { env: Record<string, string> }> {
  return resolveAgainAfterRefreshOnMissingProgram(
    async () => {
      const env = withoutPiCallerEnv({
        ...(await input.environment()),
        PI_CODING_AGENT_DIR: input.accountDir
      })
      assertStructuredAgentResolutionCurrent(input.operation)
      return { env, ...resolveOmpRpcCommand(env, input.settings) }
    },
    input.refreshAfterMiss,
    { env: (resolved) => resolved.env, cwd: () => input.cwd, signal: input.operation?.signal },
    input.operation
  )
}

export const ompRpcProviderLink: typeof piRpcProviderLink = (launch, ...args) => {
  const link = piRpcProviderLink(launch, ...args)
  const previous = launch.previous?.handle
  return {
    ...link,
    // Keep a saved chat's immutable identity namespace while using RPC to open its transcript.
    handle:
      previous?.agent === 'omp' && previous.transport === 'acp'
        ? { ...previous }
        : { ...link.handle, agent: 'omp' }
  }
}

export function buildOmpRpcLaunch(
  options: PiRpcLaunchOptions,
  input?: Pick<StructuredAgentSessionAcquireInput, 'options'>
): ReturnType<typeof buildPiRpcLaunch> {
  const model = input?.options?.model
  const selected = model ? parsePiModelOptionId(model) : undefined
  // OMP restores the saved model before accepting set_model RPC requests.
  const launch = buildPiRpcLaunch({
    ...options,
    fullAccess: true,
    extraArgs: [
      ...(options.extraArgs ?? []),
      ...(selected ? ['--provider', selected.provider, '--model', selected.modelId] : [])
    ]
  })
  const modeIndex = (options.prefixArgs?.length ?? 0) + 1
  return {
    ...launch,
    args: launch.args.map((arg, index) => (index === modeIndex ? 'rpc-ui' : arg))
  }
}

/** Resolve both native RPC handles and legacy OMP ACP handles to the JSONL file RPC can resume. */
export async function resolveOmpRpcResume(input: {
  previous: AgentSessionProviderHandleLink
  cwd: string
  env: Record<string, string>
  priorLineage?: readonly string[]
}): Promise<{ sessionFile: string; lineage: readonly string[] }> {
  const { previous, cwd, env } = input
  if (previous.handle.agent !== 'omp') {
    throw new Error('OMP resume handle belongs to a different agent')
  }
  let sessionFile: string
  if (previous.handle.transport === 'jsonl-rpc') {
    if (!isAbsolute(previous.handle.nativeId)) {
      throw new Error('OMP resume requires an RPC session file')
    }
    sessionFile = previous.handle.nativeId
  } else if (previous.handle.transport === 'acp') {
    const homeDir = env.USERPROFILE ?? env.HOME ?? homedir()
    const sessionsDir = resolveOmpSessionsDir({ env, homeDir })
    const found = await findOmpSessionByCwd({
      sessionsDir,
      sessionId: previous.handle.nativeId,
      cwd,
      homeDir,
      env,
      strictErrors: true
    })
    if (!found) {
      throw new Error(
        'OMP ACP session transcript is missing; create a new chat or restore the session file'
      )
    }
    sessionFile = found
  } else {
    throw new Error('OMP resume handle uses an unsupported transport')
  }
  const header = await readPiSessionHeader(sessionFile, { titleSlot: true })
  if (!header) {
    throw new Error('OMP session file is missing; create a new chat or restore the session file')
  }
  if (
    !header.id ||
    !SESSION_FILE_ID_LAYOUTS.omp.fileMatchesId(sessionFile, header.id) ||
    (previous.handle.transport === 'acp' && header.id !== previous.handle.nativeId)
  ) {
    throw new Error('OMP session file identity does not match its handle')
  }
  if (!(await samePiDirectory(header.cwd, cwd))) {
    throw new Error('OMP session belongs to a different working directory')
  }
  const lineage = new Set(
    [...(input.priorLineage ?? []), previous.handle.nativeId, sessionFile].filter(
      (value) => value.trim().length > 0
    )
  )
  return { sessionFile, lineage: [...lineage] }
}
