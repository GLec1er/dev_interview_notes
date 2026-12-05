import { describe, expect, it } from 'vitest';
import type { RoadmapStep } from './roadmapUtils';
import { openLine, stepLine, toggleLine } from './bitRoadmap';

const step = (id: string, title: string, done: number, total: number, status: RoadmapStep['status']): RoadmapStep => ({
  id,
  title,
  completed: done,
  total,
  status,
  link: null,
  about: null,
  linkDone: false,
  items: Array.from({ length: total }, (_, i) => ({ id: `${id}-${i}`, is_completed: i < done }) as RoadmapStep['items'][number]),
});

describe('Bit roadmap lines', () => {
  const steps = [step('a', 'Основы', 2, 2, 'completed'), step('b', 'Асинхронность', 2, 3, 'current'), step('c', 'Тесты', 0, 2, 'future')];

  it('names the current step and progress when a roadmap opens', () => {
    expect(openLine('Python', steps).text).toMatch(/пройдено 57%.*«Асинхронность».*1 вопрос\./);
    const chapter = { ...step('d', 'Hotel Reservation', 0, 0, 'current'), link: '/system-design/ch7', total: 1 };
    expect(openLine('SD', [step('a', 'Основы', 2, 2, 'completed'), chapter]).text).toMatch(/осталось: глава симулятора\./);
    expect(stepLine(chapter).text).toMatch(/открой главу в симуляторе/);
    expect(openLine('Python', [step('a', 'Основы', 0, 2, 'current')]).text).toMatch(/Новый маршрут/);
  });

  it('celebrates closing a step and points to the next one', () => {
    expect(toggleLine(steps, 'b-2', true).text).toBe('Шаг «Асинхронность» закрыт! Дальше — «Тесты».');
  });

  it('celebrates the whole roadmap on the last question', () => {
    const almost = [step('a', 'Основы', 2, 2, 'completed'), step('b', 'Асинхронность', 2, 3, 'current')];
    expect(toggleLine(almost, 'b-2', true).text).toMatch(/Роадмап пройден полностью/);
  });

  it('counts what is left in the step', () => {
    expect(toggleLine(steps, 'c-0', true).text).toMatch(/1 вопрос/);
    expect(toggleLine(steps, 'a-0', false).tone).toBe('calm');
  });
});
