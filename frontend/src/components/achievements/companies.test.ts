import { describe, expect, it } from 'vitest';
import { barcode, companyBadges, funnelCaption, funnelPosition, offerBadge, offerGrade, stageThreshold } from './companies';

const company = (id: string, total: number, done: number) => ({
  id,
  name: `Co ${id}`,
  slug: id,
  questions_count: total,
  completed_questions_count: done,
});

describe('воронка найма', () => {
  it('пороги этапов: отклик с первого вопроса, дальше доли пула', () => {
    expect([0, 1, 2, 3, 4].map((i) => stageThreshold(10, i))).toEqual([1, 3, 5, 8, 10]);
  });

  it('у компании с одним вопросом весь путь проходится одним ответом', () => {
    expect(funnelPosition(1, 1)).toMatchObject({ reached: 4, next: null });
  });

  it('показывает текущий этап и сколько до следующего', () => {
    const pos = funnelPosition(4, 10);
    expect(pos.stage?.label).toBe('Скрининг');
    expect(pos.next?.label).toBe('Техсекция');
    expect(pos.leftToNext).toBe(1);
    expect(funnelCaption(9, 10)).toBe('До оффера 1 вопрос');
    expect(funnelCaption(0, 10)).toBe('Откликнитесь: пройдите первый вопрос');
  });
});

describe('офферы', () => {
  it('грейд пропуска по размеру пула вопросов', () => {
    expect([1, 3, 4, 9, 10, 14].map(offerGrade)).toEqual(['junior', 'junior', 'middle', 'middle', 'senior', 'senior']);
  });

  it('оффер — все вопросы компании пройдены', () => {
    expect(offerBadge(company('a', 5, 5))).toMatchObject({ unlocked: true, title: 'Оффер от Co a', offer: { grade: 'middle' } });
    expect(offerBadge(company('b', 5, 4)).unlocked).toBe(false);
    expect(offerBadge(company('c', 0, 0)).unlocked).toBe(false);
  });

  it('значки коллекции: финал, число офферов, Senior', () => {
    const offers = [company('a', 1, 1), company('b', 12, 12), company('c', 8, 6), company('d', 2, 0)].map(offerBadge);
    const byId = new Map(companyBadges(offers).map((b) => [b.id, b]));
    expect(byId.get('co:final')?.unlocked).toBe(true);
    expect(byId.get('co:offers-1')?.unlocked).toBe(true);
    expect(byId.get('co:offers-3')).toMatchObject({ unlocked: false, progress: 2, target: 3 });
    // компаний меньше десяти — ступень «десять офферов» не показываем
    expect(byId.has('co:offers-10')).toBe(false);
    expect(byId.get('co:senior')?.unlocked).toBe(true);
  });

  it('штрихкод пропуска стабилен для компании', () => {
    expect(barcode('yandex')).toEqual(barcode('yandex'));
    expect(barcode('yandex')).not.toEqual(barcode('avito'));
  });
});
