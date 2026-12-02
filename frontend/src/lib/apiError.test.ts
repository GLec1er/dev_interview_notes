import { describe, expect, it } from 'vitest';
import { getApiErrorMessage } from './apiError';

const axiosError = (data: unknown, message = 'Request failed') => ({
  response: { data },
  message,
});

describe('getApiErrorMessage', () => {
  it('returns string detail from HTTPException', () => {
    expect(getApiErrorMessage(axiosError({ detail: 'Invalid credentials' }))).toBe(
      'Invalid credentials',
    );
  });

  it('joins pydantic 422 messages and strips the "Value error," prefix', () => {
    const err = axiosError({
      detail: [
        {
          msg: 'Value error, Пароль должен содержать цифру',
          loc: ['body', 'password'],
        },
        { msg: 'Field required', loc: ['body', 'email'] },
      ],
    });
    expect(getApiErrorMessage(err)).toBe('Пароль должен содержать цифру. Field required');
  });

  it('falls back to data.message, then error.message, then the default', () => {
    expect(getApiErrorMessage(axiosError({ message: 'from message' }))).toBe('from message');
    expect(getApiErrorMessage({ message: 'network down' })).toBe('network down');
    expect(getApiErrorMessage(undefined)).toBe('Что-то пошло не так');
    expect(getApiErrorMessage(null, 'custom')).toBe('custom');
  });

  it('ignores empty detail and non-string messages', () => {
    expect(getApiErrorMessage(axiosError({ detail: '' }, ''), 'fallback')).toBe('fallback');
    expect(getApiErrorMessage(axiosError({ detail: [] }, ''), 'fallback')).toBe('fallback');
    expect(getApiErrorMessage(axiosError({ detail: { x: 1 } }, ''), 'fallback')).toBe('fallback');
  });
});
