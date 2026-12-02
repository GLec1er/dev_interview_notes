type ValidationItem = { msg?: string; loc?: Array<string | number> };

type ErrorLike = {
  response?: { data?: { detail?: unknown; message?: unknown } };
  message?: string;
};

const cleanMsg = (msg: string) => msg.replace(/^Value error,\s*/i, '');

/**
 * Turns an axios/FastAPI error into a displayable string.
 * `detail` is a string for HTTPException and an array of {msg, loc} for 422.
 */
export function getApiErrorMessage(err: unknown, fallback = 'Что-то пошло не так'): string {
  const e = err as ErrorLike | undefined;
  const detail = e?.response?.data?.detail;

  if (typeof detail === 'string' && detail) return detail;
  if (Array.isArray(detail)) {
    const parts = (detail as ValidationItem[])
      .map((d) => (typeof d?.msg === 'string' ? cleanMsg(d.msg) : ''))
      .filter(Boolean);
    if (parts.length) return parts.join('. ');
  }

  const message = e?.response?.data?.message;
  if (typeof message === 'string' && message) return message;
  if (typeof e?.message === 'string' && e.message) return e.message;
  return fallback;
}
