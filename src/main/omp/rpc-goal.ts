import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { JsonlRpcResponseError } from '../jsonl-rpc/peer'
import type { PiRpcConnection } from '../pi/rpc/rpc-session'

export const goalSchema = lazyZodSchema(() =>
  z.object({
    id: z.string(),
    objective: z.string(),
    status: z.enum(['active', 'paused', 'budget-limited', 'complete', 'dropped']),
    tokenBudget: z.number().optional(),
    tokensUsed: z.number(),
    timeUsedSeconds: z.number(),
    createdAt: z.number(),
    updatedAt: z.number()
  })
)

export const goalResponseSchema = lazyZodSchema(() => z.object({ goal: goalSchema.nullable() }))

export async function supportsOmpGoal(
  rpc: Pick<PiRpcConnection, 'request'>
): Promise<boolean | undefined> {
  try {
    const response = await rpc.request('goal', { op: 'get' }, { timeoutMs: 2_000 })
    return goalResponseSchema.safeParse(response).success ? true : undefined
  } catch (error) {
    if (
      error instanceof JsonlRpcResponseError &&
      error.command === 'goal' &&
      error.message === 'Unknown command: goal'
    ) {
      return false
    }
    return undefined
  }
}
