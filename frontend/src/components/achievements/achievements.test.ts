import { describe, expect, it } from 'vitest';
import type { RoadmapQuestionItem } from '../../services/roadmapService';
import { freshUnlocks, generalBadges, rankStatus, roadmapBadges } from './achievements';

const item = (id: string, difficulty: 'easy' | 'medium' | 'hard', done: boolean): RoadmapQuestionItem => ({
  id,
  title: id,
  slug: id,
  difficulty,
  order: 0,
  is_completed: done,
});

const roadmap = (items: RoadmapQuestionItem[]) => ({ slug: 'python', title: 'Python', items });
const byId = (badges: ReturnType<typeof roadmapBadges>) => new Map(badges.map((b) => [b.id.split(':').pop()!, b]));

describe('roadmapBadges', () => {
  it('ранги накопительные: все лёгкие → лёгкие и средние → весь роадмап', () => {
    const items = [item('e1', 'easy', true), item('e2', 'easy', true), item('m1', 'medium', true), item('h1', 'hard', false)];
    const b = byId(roadmapBadges(roadmap(items), [{ id: 's1', title: 'Основы', completed: 2, total: 2 }]));
    expect(b.get('bronze')).toMatchObject({ title: 'Питонист', unlocked: true });
    expect(b.get('silver')).toMatchObject({ title: 'Суперпитонист', unlocked: true });
    expect(b.get('gold')).toMatchObject({ title: 'Гиперпитонист', unlocked: false, progress: 3, target: 4 });
    expect(b.get('s1')).toMatchObject({ unlocked: true, title: 'Шаг 1: Основы', stamp: { kind: 'step', mark: '1' } });
    expect(b.get('half')?.unlocked).toBe(true);
  });

  it('без вопросов нужной сложности ранг не выдаётся даром', () => {
    const items = [item('m1', 'medium', false), item('h1', 'hard', false)];
    const b = byId(roadmapBadges(roadmap(items), [{ id: 's1', title: 'Основы', completed: 0, total: 2 }]));
    expect(b.get('bronze')).toMatchObject({ unlocked: false, target: 2 });
  });

  it('штамп за каждый непустой шаг, ранги — визы', () => {
    const steps = [
      { id: 'a', title: 'A', completed: 1, total: 1 },
      { id: 'b', title: 'B', completed: 0, total: 0 },
      { id: 'c', title: 'C', completed: 1, total: 2 },
    ];
    const badges = roadmapBadges(roadmap([item('e1', 'easy', true)]), steps);
    expect(badges.filter((x) => x.stamp?.kind === 'step').map((x) => [x.stamp?.mark, x.unlocked])).toEqual([
      ['1', true],
      ['3', false],
    ]);
    expect(badges.filter((x) => x.stamp?.kind === 'visa').map((x) => x.tier)).toEqual(['bronze', 'silver', 'gold']);
  });

  it('неизвестный роадмап получает общие названия рангов', () => {
    const badges = roadmapBadges({ slug: 'go', title: 'Go', items: [item('e', 'easy', false)] }, []);
    expect(badges.map((x) => x.title)).toContain('Гуру · Go');
  });
});

describe('rankStatus', () => {
  it('показывает текущий ранг и сколько осталось до следующего', () => {
    const items = [item('e1', 'easy', true), item('m1', 'medium', false), item('m2', 'medium', false)];
    const { current, next, left } = rankStatus(roadmapBadges(roadmap(items), []));
    expect(current?.title).toBe('Питонист');
    expect(next?.title).toBe('Суперпитонист');
    expect(left).toBe(2);
  });
});

describe('generalBadges', () => {
  const stats = {
    total: 100,
    total_completed: 50,
    total_easy: 30,
    easy_completed: 30,
    total_medium: 50,
    medium_completed: 20,
    total_hard: 20,
    hard_completed: 0,
  };

  it('пороги по доле всех вопросов и по сложности', () => {
    const badges = new Map(generalBadges(stats, 0, 3).map((b) => [b.id, b]));
    expect(badges.get('all:50')?.unlocked).toBe(true);
    expect(badges.get('all:100')?.unlocked).toBe(false);
    expect(badges.get('all:easy')?.unlocked).toBe(true);
    expect(badges.get('all:hard')?.unlocked).toBe(false);
    expect(badges.get('all:roadmap-finisher')?.unlocked).toBe(false);
  });

  it('поздравляем только с неувиденными значками', () => {
    const badges = generalBadges(stats, 1, 3);
    const fresh = freshUnlocks(badges, new Set(['all:10', 'all:25']));
    expect(fresh.map((b) => b.id)).toEqual(['all:50', 'all:easy', 'all:roadmap-finisher']);
  });
});
