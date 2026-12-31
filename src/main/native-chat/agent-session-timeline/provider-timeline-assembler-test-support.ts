import { readTestJournalItems } from '../agent-session-journal/chat-reads/journal-observation.test-support'
// Exercise grammar events through the real deferred sink and on-disk journal.

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type {
  AgentJournalApprovalItem,
  AgentJournalRenderItem,
  AgentJournalTurnLifecycle
} from '#shared/agent-session/journal/agent-session-journal-types'
import { readAgentJournalTurn } from '#shared/agent-session/lifecycle/records/agent-session-turn-record'
import {
  closeTestJournalHostDatabase,
  createTrackedJournalOpener
} from '../agent-session-journal/store-lifecycle/journal-host-database-test-support'
import type { AgentSessionJournal } from '../agent-session-journal/store/journal-store'
import {
  createDeferredStructuredAgentSessionEventSink,
  type StructuredAgentSessionEventSink
} from '../agent-session-wire/journal-ingress/structured-agent-session-event-sink'
import { testEventSinkLogging } from '../agent-session-wire/host/testing/structured-agent-session-logger.test-fixture'
import {
  createProviderTimelineAssembler,
  type ProviderTimelineAssembler
} from './provider-timeline-assembler'
import '../agent-session-wire/termination/structured-agent-session-dead-generation-settlement'
import { settleStaleStructuredAgentSessionState } from '../agent-session-wire/termination/structured-agent-session-stale-state-settlement'
import { createLegacyProviderTimelineIdentityScheme } from './provider-timeline-identity'
import { providerTimelineSink, type ProviderTimelineSink } from './provider-timeline-plan'
import { boundTarget } from './provider-timeline-bound-target-test-support'

type TestJournalOptions = Parameters<ReturnType<typeof createTrackedJournalOpener>['open']>[0]
type ProviderTimelineAssemblerDeps = Parameters<typeof createProviderTimelineAssembler>[0]
export const SESSION = 'session-timeline'
export const AGENT = 'grok'
export const GENERATION = 'gen-1'
export const NAMESPACE = 'provider-session-1'

const scheme = createLegacyProviderTimelineIdentityScheme({ agent: AGENT, sessionId: SESSION })

function providerTurnId(turnKey: string, namespace = NAMESPACE): string {
  return scheme.turnId({ namespace, key: { source: 'provider', value: turnKey } })
}

export const pendingApproval: AgentJournalApprovalItem = {
  kind: 'approval',
  title: 'Run?',
  detail: null,
  options: [{ id: 'allow', label: 'Allow' }],
  resolution: { state: 'pending', selectedOptionId: null, resolvedBy: null, resolvedAt: null }
}

const journals = createTrackedJournalOpener()
const cleanups: (() => Promise<void>)[] = []
const roots: string[] = []

export async function closeProviderTimelineRigs(): Promise<void> {
  for (const cleanup of cleanups.splice(0)) {
    await cleanup()
  }
  await journals.closeAll()
  for (const root of roots.splice(0)) {
    await rm(root, { recursive: true, force: true })
  }
}

export type ProviderTimelineRig = {
  journal: AgentSessionJournal
  assembler: ProviderTimelineAssembler
  sink: ProviderTimelineSink
  eventSink: StructuredAgentSessionEventSink
  /** Drop buffered text, sweep the dead generation, then create the next child’s assembler. */
  restart(overrides?: Partial<ProviderTimelineAssemblerDeps>): Promise<ProviderTimelineAssembler>
  /** Alternate same-generation assembler; leave the original unused. */
  assemble(overrides?: Partial<ProviderTimelineAssemblerDeps>): ProviderTimelineAssembler
  rows(): Promise<AgentJournalRenderItem[]>
  reopenJournal(): Promise<AgentSessionJournal>
  row(itemId: string): Promise<AgentJournalRenderItem | undefined>
  turn(turnKey: string, namespace?: string): Promise<AgentJournalTurnLifecycle | undefined>
  turns(): Promise<AgentJournalTurnLifecycle[]>
}

/** Override journalIdentity when the lane writes another agent’s journal directly. */
export async function openProviderTimelineRig(
  overrides: Partial<ProviderTimelineAssemblerDeps> = {},
  journalIdentity: Partial<Pick<TestJournalOptions['identity'], 'agent' | 'providerHandle'>> = {}
): Promise<ProviderTimelineRig> {
  const root = await mkdtemp(join(tmpdir(), 'orca-provider-timeline-'))
  roots.push(root)
  const journalOptions: TestJournalOptions = {
    identity: {
      sessionId: SESSION,
      workspaceId: 'workspace-1',
      hostId: 'local',
      agent: AGENT,
      providerHandle: { transport: 'acp', agent: AGENT, nativeId: 'provider-session-1' },
      ...journalIdentity
    },
    stateDirectory: root,
    now: () => 1_000
  }
  let journal = await journals.open(journalOptions)
  const deferred = createDeferredStructuredAgentSessionEventSink(testEventSinkLogging())
  deferred.bind(boundTarget(journal))
  cleanups.push(async () => {
    deferred.close()
  })
  const sink = providerTimelineSink(deferred.sink)
  if (!sink) {
    throw new Error('the deferred sink offers transitions')
  }
  // Flush windows before reads unless the test supplies its own scheduling.
  const windows = new Set<() => void>()
  const elapse = () => {
    // Retries scheduled by refused flushes wait for the next read.
    const due = Array.from(windows)
    windows.clear()
    due.forEach((run) => run())
  }
  const build = (more: Partial<ProviderTimelineAssemblerDeps> = {}) =>
    createProviderTimelineAssembler({
      sink,
      sessionId: SESSION,
      agent: AGENT,
      generation: GENERATION,
      namespace: NAMESPACE,
      schedule: (run) => {
        windows.add(run)
        return () => windows.delete(run)
      },
      ...overrides,
      ...more
    })
  const rows = async () => {
    elapse()
    await deferred.drained()
    return await readTestJournalItems(journal)
  }
  const turns = async () =>
    (await rows()).flatMap((item) => {
      const turn = readAgentJournalTurn(item.body)
      return turn ? [turn] : []
    })
  let generations = 1
  const rig: ProviderTimelineRig = {
    journal,
    assembler: build(),
    sink,
    eventSink: deferred.sink,
    reopenJournal: async () => {
      await rows()
      await journal.close()
      await closeTestJournalHostDatabase(root)
      journal = await journals.open(journalOptions)
      rig.journal = journal
      return journal
    },
    restart: async (more = {}) => {
      generations += 1
      const generation = more.generation ?? `gen-${generations}`
      // Dispose drops the dead child’s buffered text, matching production.
      await deferred.drained()
      rig.assembler.dispose()
      await settleStaleStructuredAgentSessionState({
        journal,
        sessionId: SESSION,
        fence: 1,
        acquisitionGeneration: generation,
        deathEvidence: null
      })
      rig.assembler = build({ ...more, generation })
      return rig.assembler
    },
    assemble: build,
    rows,
    row: async (itemId) => (await rows()).find((item) => item.itemId === itemId),
    turns,
    turn: async (turnKey, namespace) => {
      const all = await turns()
      return (
        all.find((turn) => turn.turnId === providerTurnId(turnKey, namespace)) ??
        all.find((turn) => turn.turnId === turnKey)
      )
    }
  }
  return rig
}
