import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'

export const storedProviderHandle = lazyZodSchema(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('codex'), threadId: z.string() }),
    z.object({ kind: z.literal('claude'), sessionId: z.string(), leafUuid: z.string().nullable() }),
    z.object({ kind: z.literal('opaque'), agent: z.string(), value: z.string() })
  ])
)
