import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import { AgentJournalThreadGoalStateSchema } from '../../../../shared/agent-session/journal/agent-session-journal-thread-goal-schema'

export const storedThreadGoal = lazyZodSchema(() => {
  const [goalSet, goalCleared] = AgentJournalThreadGoalStateSchema.options[0].options
  return z.discriminatedUnion('state', [
    goalSet.extend({
      // Older OMP adapters persisted the native goal ID.
      goal: goalSet.shape.goal.extend({ id: z.string().optional() })
    }),
    goalCleared
  ])
})
