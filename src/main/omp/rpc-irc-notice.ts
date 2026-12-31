import type { NativeChatTextBlock } from '../../shared/native-chat/native-chat-types'
import { extractString } from '../../shared/text/trimmed-string'
import { asRecord } from '../ai-vault/parsing/session-record-fields'

export function ompIncomingIrcBlock(record: Record<string, unknown>): NativeChatTextBlock | null {
  if (
    record.customType !== 'irc:incoming' ||
    typeof record.content !== 'string' ||
    !record.content.startsWith('<irc>')
  ) {
    return null
  }
  const details = asRecord(record.details)
  const from = extractString(details?.from)
  const message = details?.message
  if (!from || typeof message !== 'string' || !message.trim()) {
    return null
  }
  const label = details?.progress === true ? 'Progress from' : 'Message from'
  return { type: 'text', text: `${label} ${from}\n\n${message}` }
}
