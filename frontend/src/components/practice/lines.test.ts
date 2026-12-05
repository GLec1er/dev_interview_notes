import { describe, expect, it } from 'vitest';
import { runLine } from './lines';
import type { CaseResult, RunOutcome } from './task';

const outcome = (results: CaseResult[], extra: Partial<RunOutcome> = {}): RunOutcome => ({
  kind: 'all',
  results,
  passed: results.filter((r) => r.status === 'pass').length,
  total: results.length,
  ...extra,
});
const fail = (got: string): CaseResult => ({ index: 0, status: 'fail', got, stdout: '', ms: 1 });

describe('runLine', () => {
  it('hints at print instead of return only when the function returns None', () => {
    expect(runLine(outcome([fail('null'), fail('null')]))!.text).toContain('print вместо return');
    expect(runLine(outcome([fail('[1, 0]'), fail('null')]))!.text).toContain('сравни «Ожидалось» с «Получено»');
  });

  it('praises a full pass and stays silent on a stopped run', () => {
    expect(runLine(outcome([{ index: 0, status: 'pass', got: '1', stdout: '', ms: 1 }]))!.tone).toBe('cheer');
    expect(runLine(outcome([], { stopped: true }))).toBeNull();
  });
});
