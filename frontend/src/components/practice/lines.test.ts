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

describe('runLine for SQL', () => {
  it('speaks about queries, not functions', () => {
    expect(runLine(outcome([], { loadError: 'syntax error at or near "FORM"' }), 'Проверить', 'sql')!.text).toContain('синтаксис');
    expect(runLine(outcome([], { loadError: 'column "bonus" does not exist' }), 'Проверить', 'sql')!.text).toContain('схемой');
    expect(runLine(outcome([{ index: 0, status: 'fail', note: 'В результате колонок: 1, а нужно 2' }]), 'Проверить', 'sql')!.text).toContain('колонок');
    expect(runLine(outcome([{ index: 0, status: 'fail', got: null }]), 'Проверить', 'sql')!.text).toContain('подсвечены');
    expect(runLine(outcome([{ index: 0, status: 'fail', note: 'Строки те же, но порядок другой — проверьте ORDER BY' }]), 'Проверить', 'sql')!.text).toContain('ORDER BY');
    expect(runLine(outcome([{ index: 0, status: 'pass' }]), 'Сдать код', 'sql')!.text).toContain('индекс');
  });
});
