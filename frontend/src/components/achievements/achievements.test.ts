import { describe, expect, it } from 'vitest';
import type { RoadmapQuestionItem } from '../../services/roadmapService';
import { freshUnlocks, generalBadges, nextBadges, rankStatus, roadmapBadges } from './achievements';
import type { Badge } from './achievements';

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
    const b = byId(roadmapBadges(roadmap(items), [{ completed: 2, total: 2 }]));
    expect(b.get('bronze')).toMatchObject({ title: 'Питонист', unlocked: true });
    expect(b.get('silver')).toMatchObject({ title: 'Суперпитонист', unlocked: true });
    expect(b.get('gold')).toMatchObject({ title: 'Гиперпитонист', unlocked: false, progress: 3, target: 4 });
    expect(b.get('first-step')?.unlocked).toBe(true);
    expect(b.get('half')?.unlocked).toBe(true);
  });

  it('без вопросов нужной сложности ранг не выдаётся даром', () => {
    const items = [item('m1', 'medium', false), item('h1', 'hard', false)];
    const b = byId(roadmapBadges(roadmap(items), [{ completed: 0, total: 2 }]));
    expect(b.get('bronze')).toMatchObject({ unlocked: false, target: 2 });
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
    const badges = new Map(generalBadges(stats, [{ done: 3, total: 10 }, { done: 8, total: 12 }, { done: 0, total: 0 }]).map((b) => [b.id, b]));
    expect(badges.get('all:50')?.unlocked).toBe(true);
    expect(badges.get('all:100')?.unlocked).toBe(false);
    expect(badges.get('all:easy')?.unlocked).toBe(true);
    expect(badges.get('all:hard')?.unlocked).toBe(false);
    const finisher = badges.get('all:roadmap-finisher');
    // ближе всех роадмап, где осталось 4 вопроса из 12
    expect([finisher?.unlocked, finisher?.progress, finisher?.target]).toEqual([false, 8, 12]);
  });

  it('поздравляем только с неувиденными значками', () => {
    const badges = generalBadges(stats, [{ done: 3, total: 10 }, { done: 12, total: 12 }]);
    const fresh = freshUnlocks(badges, new Set(['all:10', 'all:25']));
    expect(fresh.map((b) => b.id)).toEqual(['all:50', 'all:easy', 'all:roadmap-finisher']);
  });
});

describe('nextBadges', () => {
  const b = (id: string, progress: number, target: number, unlocked = false): Badge => ({
    id, title: id, description: '', tier: 'bronze', glyph: '', group: 'g', progress, target, unlocked,
  });
  it('picks locked badges with the fewest questions left', () => {
    const list = [b('done', 4, 4, true), b('far', 10, 1100), b('near', 0, 4), b('half', 2, 4), b('empty', 0, 0)];
    expect(nextBadges(list, 2).map((x) => x.id)).toEqual(['half', 'near']);
  });
});
