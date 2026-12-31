const RESOURCE_ADDRESS = /^\[?[a-z][a-z\d+.-]+:\/\//i
const PREFIXED_CONFLICT_ADDRESS = /:conflict:\/\//i

/** OMP tool targets can be resource addresses. A single-letter drive prefix is a path. */
export function isOmpResourceTarget(target: string): boolean {
  return RESOURCE_ADDRESS.test(target) || PREFIXED_CONFLICT_ADDRESS.test(target)
}
