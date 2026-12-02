/** Допускает только внутренний путь: защита от open redirect через state.returnTo. */
export const safeReturnTo = (candidate: unknown): string =>
  typeof candidate === 'string' &&
  candidate.startsWith('/') &&
  !candidate.startsWith('//') &&
  !candidate.includes('\\')
    ? candidate
    : '/';
