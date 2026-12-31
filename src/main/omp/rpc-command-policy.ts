import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'

const commandsSchema = lazyZodSchema(() =>
  z.object({
    commands: z.array(
      z.looseObject({
        name: z.string(),
        source: z.string().optional(),
        aliases: z.array(z.string()).optional()
      })
    )
  })
)

export class OmpRpcCommandPolicy {
  private blocked = new Set<string>()

  update(answer: unknown, supportsGoal = false): unknown {
    const result = commandsSchema.parse(answer)
    this.blocked = new Set(
      result.commands.flatMap((command) =>
        command.source === 'builtin' && ['move', 'wt', 'worktree'].includes(command.name)
          ? [command.name, ...(command.aliases ?? [])]
          : []
      )
    )
    const commands = result.commands.filter((command) => !this.blocked.has(command.name))
    // OMP exposes Goal as a dedicated RPC, outside the agent's slash command catalog.
    if (supportsGoal && !commands.some((command) => command.name === 'goal')) {
      commands.push({ name: 'goal', source: 'builtin', description: 'Set or view the goal' })
    }
    return { ...result, commands }
  }

  refuses(message: unknown): boolean {
    return (
      typeof message === 'string' &&
      this.blocked.has(/^\/([^\s:]+)(?:[\s:]|$)/.exec(message.trim())?.[1] ?? '')
    )
  }
}
