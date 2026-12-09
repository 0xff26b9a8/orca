import {
  agentSessionFailureFact,
  providerDiagnostic
} from '../../../shared/agent-session/failures/agent-session-failure'
import { agentSessionFailureWords } from '../../../shared/agent-session/failures/agent-session-failure-words'
import type { JsonlRpcRecord } from '../../jsonl-rpc/peer'
import type { ProviderTimelineEvent } from '../../native-chat/agent-session-timeline/provider-timeline-event'
import { piRpcFailureFact } from './prompts/rpc-prompt-delivery'

export function piRpcRetryFailure(frame: JsonlRpcRecord, agentName = 'Pi') {
  if (frame.success === true) {
    return undefined
  }
  const detail = typeof frame.finalError === 'string' ? frame.finalError : ''
  return piRpcFailureFact(detail || `${agentName} auto-retry failed`, 'providerResponseFailed')
}

export function piRpcRetryActivity(frame: JsonlRpcRecord, agentName = 'Pi'): ProviderTimelineEvent {
  return {
    type: 'activity',
    text:
      frame.type === 'auto_retry_start'
        ? agentSessionFailureWords(
            agentSessionFailureFact('providerRetrying', {
              detail:
                typeof frame.errorMessage === 'string'
                  ? providerDiagnostic(frame.errorMessage, 'person')
                  : undefined
            }),
            { agentName, surface: 'row' }
          ).text
        : null
  }
}
