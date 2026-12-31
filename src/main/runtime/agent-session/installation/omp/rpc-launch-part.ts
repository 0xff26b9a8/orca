import { mkdir, writeFile } from 'node:fs/promises'
import { checkAgentCliVersion } from '../../../../agent-launch/preflight/agent-cli-version-probe'
import { AgentCliInstallationError } from '../../../../native-chat/agent-launch/agent-cli-installation-error'
import { requireLegacyAgentSessionAccountHome } from '#shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { isWindowsProcessStartTimeAvailable } from '../../../../windows/windows-process-table'
import type { StructuredAgentLaunchPartResolver } from '../../launch/structured-agent-launch-composition'
import { join } from 'node:path'
import { agentSessionProviderHandleChainHead } from '#shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import type { PiRpcResolvedLaunch } from '../../../../pi/rpc/launch/rpc-launch-resolution'
import { withPiVisualsEnv } from '../../../../pi/rpc/launch/rpc-launch'
import {
  resolveOmpRpcInvocation,
  resolveOmpRpcResume,
  OMP_RPC_MINIMUM_VERSIONS
} from '../../../../omp/rpc-launch'

export function ompRpcLaunchPart(
  stateDirectory: string
): StructuredAgentLaunchPartResolver<PiRpcResolvedLaunch> {
  return async (basis) => {
    const { record } = basis
    if (process.platform === 'win32' && !isWindowsProcessStartTimeAvailable()) {
      throw new Error('OMP structured sessions require Windows process creation-time proof')
    }
    const account = requireLegacyAgentSessionAccountHome(record.accountHome)
    const cwd = await basis.launchDirectory()
    const { env, command, prefixArgs } = await resolveOmpRpcInvocation({
      accountDir: account.path,
      environment: basis.environment,
      settings: basis.commandSettings(),
      cwd,
      refreshAfterMiss: basis.refreshAfterMissingProgram
    })
    const version = await checkAgentCliVersion(
      { program: command, prefixArgs, cwd, env },
      OMP_RPC_MINIMUM_VERSIONS
    )
    if (version.status === 'tooOld') {
      throw AgentCliInstallationError.tooOld('omp', version)
    }
    const previous = agentSessionProviderHandleChainHead(record.providerHandleChain)
    let sessionFile: string | undefined
    let lineage: readonly string[] | undefined
    if (previous) {
      const resolved = await resolveOmpRpcResume({
        previous,
        cwd,
        env,
        priorLineage: record.providerHandleChain.map((link) => link.handle.nativeId)
      })
      sessionFile = resolved.sessionFile
      lineage = resolved.lineage
    }
    const overlay = join(stateDirectory, 'omp-rpc', 'goal.yml')
    await mkdir(join(stateDirectory, 'omp-rpc'), { recursive: true })
    await writeFile(
      overlay,
      'goal:\n  continuationModes: [interactive, rpc]\nask:\n  timeout: 0\n',
      {
        mode: 0o600,
        flag: 'wx'
      }
    ).catch((error) => {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
        throw error
      }
    })
    return {
      launch: {
        command,
        prefixArgs,
        fullAccess: true,
        previous,
        extraArgs: [...(record.launchArgs ?? []), '--config', overlay],
        ...(sessionFile ? { sessionFile, lineage } : {})
      },
      ...withPiVisualsEnv(env, null)
    }
  }
}
