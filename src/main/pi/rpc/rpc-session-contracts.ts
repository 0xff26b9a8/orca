import type { PiRpcModel } from './options/rpc-model-schema'
import type {
  JsonlRpcAgentConnection,
  JsonlRpcAgentConnectionOptions
} from '../../jsonl-rpc/agent-connection'
import type { JsonlRpcRecord } from '../../jsonl-rpc/peer'
import type { JsonlRpcRequestOptions } from '../../jsonl-rpc/peer-oversized-record'
import type { JsonlRpcTimelineLane } from '../../jsonl-rpc/timeline-lane'
import type { PiRpcDialogCallbacks } from './rpc-dialog-callbacks'
import type { piRpcProviderLink, PiRpcResolvedLaunch } from './launch/rpc-launch-resolution'
import type { PiRpcSession } from './rpc-session'
import type { buildPiRpcLaunch } from './launch/rpc-launch'
import type { PiHistoryCaptureDeps } from './history/rpc-history-capture'
import type { PiRpcState } from './rpc-protocol'
import type {
  StructuredAgentSessionAcquireInput,
  StructuredAgentSessionLifecycleEvent,
  AgentSessionDispatchOutcome
} from '../../native-chat/agent-session-wire/providers/structured-agent-session-adapter'
import type { StructuredAgentSessionLogger } from '../../native-chat/agent-session-wire/host/structured-agent-session-logger'
import type { ProviderProcessLaunch } from '../../provider-process/provider-process-launch'
import type { AgentChildWorkEvidence } from '../../../shared/agent-status/child-work/agent-status-child-work-evidence'
import type { StructuredAgentSessionChildWorkProducer } from '../../native-chat/agent-session-wire/observations/structured-agent-session-subagent-rows'
import type { AgentSessionExecutionOptions } from '../../../shared/agent-session/options/protocol/agent-session-execution-options'
import type { StructuredAgentSessionAtRestCommands } from '../../native-chat/agent-session-wire/options/structured-agent-session-at-rest-commands'

export type PiRpcTurnDeps = {
  agentName?: string
  correlatedPrompts?: boolean
  lane: JsonlRpcTimelineLane
  generation: string
  send: (frame: JsonlRpcRecord) => Promise<void>
  rootExited?: () => boolean
  request: (
    cmd: string,
    params?: Record<string, unknown>,
    opts?: JsonlRpcRequestOptions
  ) => Promise<unknown>
  settled: (id: string, outcome: AgentSessionDispatchOutcome) => void
  accepting?: (id: string, opener: boolean) => void
  idle: () => void
  claimHistory?: () => void
  showsIdleRow: () => boolean
  failed: (error: Error) => void
  diagnostic?: (error: unknown) => void
  prepareStateObservation?: () => (state: PiRpcState) => void
  accountDir?: string
  onModelInForce?: (model: PiRpcModel | undefined) => void
  onStateObserved?: (state: PiRpcState) => void
  onUsageObserved?: (usedTokens: number, activeTurnId: string | undefined) => void
  onCompactionStart?: () => void
  onCompactionEnd?: () => void
  onInterrupt?: () => void
  reattached?: boolean
  endedReplay?: boolean
  replaying?: () => boolean
}

export type PiRpcKeptWork = {
  turnId: string | null
  turnItemId: string | null
  userItemId: string | null
  startedAt: number | null
}

export type PiRpcDialogs = Pick<
  PiRpcDialogCallbacks,
  | 'receive'
  | 'respond'
  | 'cancelAll'
  | 'close'
  | 'backgroundWork'
  | 'hasPending'
  | 'liveSubagents'
  | 'liveCommands'
>

export type PiRpcConnection = Pick<
  JsonlRpcAgentConnection,
  | 'request'
  | 'send'
  | 'close'
  | 'pauseReading'
  | 'resumeReading'
  | 'pid'
  | 'closed'
  | 'rootVerdict'
  | 'processless'
  | 'spawnAbsence'
  | 'lastCloseResult'
  | 'onExit'
> &
  Partial<Pick<JsonlRpcAgentConnection, 'spawned' | 'outcomeLost' | 'requestIdPrefix'>> & {
    thinkingLevels?: () => Promise<string[]>
  }
export type PiRpcSessionDeps = PiHistoryCaptureDeps & {
  onChildWorkEvidence?: (
    sessionId: string,
    evidence: AgentChildWorkEvidence[],
    producer?: StructuredAgentSessionChildWorkProducer
  ) => void
  dialect?: {
    agent: string
    correlatedPrompts?: boolean
    idleAbort?: boolean
    providerLink: typeof piRpcProviderLink
    prepare?: (connection: PiRpcConnection) => Promise<void>
    dispatchOptions?: {
      keys: readonly (keyof AgentSessionExecutionOptions)[]
      alwaysWrite?: readonly (keyof AgentSessionExecutionOptions)[]
      write: (
        session: PiRpcSession,
        key: keyof AgentSessionExecutionOptions,
        value: string,
        signal?: AbortSignal
      ) => Promise<unknown>
    }
    dialogs?: (
      lane: JsonlRpcTimelineLane,
      send: (frame: JsonlRpcRecord) => Promise<void>,
      fail: (error: Error) => void,
      backgroundWorkDirectory: string | null,
      onChildWork: (evidence: AgentChildWorkEvidence[]) => void
    ) => PiRpcDialogs
    receive?: (frame: JsonlRpcRecord, session: PiRpcSession) => boolean
  }
  openConnection?: (
    launch: ProviderProcessLaunch,
    handlers: JsonlRpcAgentConnectionOptions
  ) => PiRpcConnection
  keptWork?: (sessionId: string) => Promise<PiRpcKeptWork | null>
  onLifecycle: (event: StructuredAgentSessionLifecycleEvent) => void
  onSettled: (input: {
    sessionId: string
    clientMessageId: string
    fence: number
    outcome: AgentSessionDispatchOutcome
  }) => void
  backgroundCompaction?: () => boolean
  copyUnsupportedModels?: Set<string>
  logger: StructuredAgentSessionLogger
}

export type PiRpcSessionAdapterDeps = PiRpcSessionDeps & {
  buildLaunch?: (
    launch: PiRpcResolvedLaunch,
    input: StructuredAgentSessionAcquireInput
  ) => ReturnType<typeof buildPiRpcLaunch>
  resolveLaunch: (input: {
    [K in 'identity' | 'spawnToken']: StructuredAgentSessionAcquireInput[K]
  }) => Promise<PiRpcResolvedLaunch>
  readProcessStartTime?: (pid: number) => Promise<number | null>
  managedExtensionsEnabled?: () => boolean
  atRestCommands?: StructuredAgentSessionAtRestCommands
}
