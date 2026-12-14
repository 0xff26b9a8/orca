import type {
  NativeChatBlock,
  NativeChatTextBlock
} from '../../shared/native-chat/native-chat-types'
import { asRecord } from '../ai-vault/parsing/session-record-fields'
import { inlineToolResultImages } from '../native-chat/transcript-decoding/transcript-record-blocks'

export function ompBackgroundNoticeBlocks(
  record: Record<string, unknown>
): NativeChatBlock[] | null {
  const notice = ompBackgroundNotice(record)
  if (!notice) {
    return null
  }
  const images = inlineToolResultImages(record.content)
  // The notice row takes the whole message, so use regular text when the job also returns images.
  return images.length > 0 ? [{ type: 'text', text: notice.text }, ...images] : [notice]
}

function ompBackgroundNotice(record: Record<string, unknown>): NativeChatTextBlock | null {
  if (record.customType !== 'async-result') {
    return null
  }
  const content = record.content
  const envelope =
    typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? asRecord(content.find((block) => asRecord(block)?.type === 'text'))?.text
        : undefined
  if (typeof envelope !== 'string' || !/^<system-notice(?:\s|>)/.test(envelope)) {
    return null
  }

  const details = asRecord(record.details)
  const jobs = Array.isArray(details?.jobs) ? details.jobs.map(asRecord) : []
  if (jobs.length > 1) {
    const failed = jobs.filter((job) => job?.status === 'failed').length
    const cancelled = jobs.filter((job) => job?.status === 'cancelled').length
    const outcomes = [failed ? `${failed} failed` : '', cancelled ? `${cancelled} cancelled` : '']
      .filter(Boolean)
      .join(', ')
    return {
      type: 'text',
      tone: failed ? 'warning' : 'notice',
      text: `${jobs.length} background jobs finished${outcomes ? ` (${outcomes})` : ''}`
    }
  }

  const job = jobs[0] ?? details
  const jobId =
    typeof job?.jobId === 'string' && /^[\w.-]{1,128}$/.test(job.jobId) ? job.jobId : undefined
  const status = job?.status
  const outcome =
    status === 'completed' || status === 'failed' || status === 'cancelled' ? status : 'finished'
  const output =
    /\r?\nOutput: (proc:\/\/([\w.-]{1,128})(?:\/streams\/\d+)?)\r?\n<\/system-notice>\s*$/.exec(
      envelope
    )
  const reference = jobId && output?.[2] === jobId ? ` · ${output[1]}` : ''
  return {
    type: 'text',
    tone: status === 'failed' ? 'warning' : 'notice',
    text: `Background job${jobId ? ` ${jobId}` : ''} ${outcome}${reference}`
  }
}
