import {
  agentSessionFailureFact,
  providerDiagnostic
} from '../../../../shared/agent-session/failures/agent-session-failure'

const MISSING_KEY_PREFIX = 'No API key found for '
const OAUTH_REFRESH_PREFIX = 'OAuth refresh failed for '
const DEAD_OAUTH_GRANT = /invalid_grant|invalid_token|unauthorized_client|\brevoked\b/i
const TEMPORARY_OAUTH_FAILURE =
  /timeout|network|fetch failed|ECONN(?:REFUSED|RESET)|ETIMEDOUT|ETIMEOUT|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|FailedToOpenSocket|EAI_AGAIN|socket hang up|\b(?:408|425|429|5\d{2})\b|rate.?limit|too many requests|temporar|unavailable|forbidden|permission_denied|cloudflare|captcha/i

function hasExpiredRefreshToken(error: string): boolean {
  let refreshToken = false
  for (const [part] of error.matchAll(/refresh[\s_]?token|expired|[\r\n\u2028\u2029]/gi)) {
    if (part.toLowerCase() === 'expired') {
      if (refreshToken) {
        return true
      }
    } else {
      refreshToken = part.length > 1
    }
  }
  return false
}

function piHttpErrorStatus(error: string): number | undefined {
  const status =
    /^([1-5]\d{2})(?:[ \t:]|$)/.exec(error)?.[1] ??
    /^[^\r\n:()]+ error \(([1-5]\d{2})\):/i.exec(error)?.[1] ??
    /^[^\r\n:()]+: ([1-5]\d{2}):/.exec(error)?.[1]
  return status === undefined ? undefined : Number(status)
}

export function isPiProviderUnauthorized(error: string): boolean {
  return !error.startsWith(OAUTH_REFRESH_PREFIX) && piHttpErrorStatus(error) === 401
}

export function piRpcFailureFact<K extends 'providerRejected' | 'providerResponseFailed'>(
  error: string,
  fallback: K,
  externalCredential = false
) {
  const signInRequired =
    error.startsWith(MISSING_KEY_PREFIX) ||
    (error.startsWith('Authentication failed for ') && error.includes("Run '/login ")) ||
    (error.startsWith(OAUTH_REFRESH_PREFIX) &&
      (DEAD_OAUTH_GRANT.test(error) ||
        hasExpiredRefreshToken(error) ||
        (/\b401\b/.test(error) && !TEMPORARY_OAUTH_FAILURE.test(error)))) ||
    (!externalCredential && isPiProviderUnauthorized(error))
  return agentSessionFailureFact(signInRequired ? 'notSignedIn' : fallback, {
    detail: providerDiagnostic(error, signInRequired ? 'log' : 'person')
  })
}
