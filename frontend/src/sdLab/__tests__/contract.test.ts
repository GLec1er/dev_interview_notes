// @vitest-environment node
/// <reference types="node" />
// Каждая глава задаёт все поля, на которые опирается общий код (перенесено из sd-lab-tests/test-contract.js).
// Общий код не подставляет умолчаний, поэтому пропущенное поле ловим здесь, а не на странице.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import * as E from '../engine';
import { CHAPTER_NUMBERS, loadChapter } from '../chapters';
import type { TuneKind } from '../types';
import { PUBLIC_SD_LAB, defaults, publicChapters, type TestLab } from './fixtures';

// adapt по всем сценариям углубления: глава 8 считается секунды, а под общим прогоном и все 15 с не предел
describe('контракт глав', { timeout: 60_000 }, () => {
  it('главы на месте: у каждой главы iframe-версии есть TS-модуль', () => {
    const dirs = publicChapters();
    assert(dirs.length >= 13, 'главы на месте');
    assert.deepStrictEqual([...CHAPTER_NUMBERS], dirs);
  });

  const shell = readFileSync(join(PUBLIC_SD_LAB, 'chapters.js'), 'utf8');
  it.each(CHAPTER_NUMBERS.map((n) => [`ch${n}`, n] as const))('%s', async (d, n) => {
    const L = (await loadChapter(n)) as TestLab,
      miss = E.contract(L);
    assert.deepStrictEqual(miss, [], `${d}: не хватает ${miss.join('; ')}`);
    assert.strictEqual(L.id, d, `${d}: id главы совпадает с папкой`);
    // Пока жива iframe-версия: глава есть в её списке и её страница подключает свой файл.
    assert(new RegExp(`dir: '${d}'`).test(shell), `${d}: есть в списке глав chapters.js`);
    const html = readFileSync(join(PUBLIC_SD_LAB, d, 'index.html'), 'utf8');
    assert(html.includes(`data-shell="${L.n}"`) && html.includes(`src="${d}.js"`), `${d}: index.html подключает свою главу`);
    // схема из книги с решениями из книги держит нагрузку по умолчанию без подгонки: иначе «📘 Оригинал» на карте
    // сразу перегружен, а «✨ Эталон» называет себя адаптацией ещё до того, как ученик тронул сценарий
    const { est, params, choices } = defaults(L);
    Object.keys(L.reference).forEach((stage) => {
      const A = E.adapt(L, stage, est, { params, choices });
      assert(A.original && A.ok, `${d}: эталон ${stage} держит нагрузку по умолчанию без изменений (${A.changes.join('; ')})`);
      // размеры в эталоне выбраны из тех, что можно выставить в настройках блока
      Object.entries(L.reference[stage].cfg || {}).forEach(([id, cfg]) => {
        const node = L.reference[stage].nodes.map((x) => ([] as (string | undefined | [number, number])[]).concat(x)).find((x) => (x[1] || x[0]) === id),
          def = node && L.blocks[node[0] as string];
        assert(def && def.tune, `${d}: настройки эталона ${stage} заданы блоку ${id}, которого нет или у которого нет настроек`);
        Object.entries(cfg).forEach(([k, v]) => {
          const f = E.TUNE[def.tune as TuneKind].find((x) => x.id === k);
          assert(f, `${d}: у блока ${id} нет настройки ${k}`);
          const opts = E.optsOf(f, def).map((o) => (typeof o === 'object' ? o.v : o));
          assert(opts.includes(v), `${d}: эталон ${stage} ставит ${id}.${k} = ${v}, а в настройках есть только ${opts.join(', ')}`);
        });
      });
    });
    // цели углубления достижимы схемой из книги хотя бы при одном сценарии
    const combos = L.scenario.reduce<Record<string, number>[]>((acc, x) => acc.flatMap((c) => x.stops.map((v) => Object.assign({}, c, { [x.id]: v }))), [{}]);
    assert(
      combos.some((c) => {
        const r = E.adapt(L, 'deep', est, { params: Object.assign({}, params, c), choices }).r;
        return L.goals.deep.every((g) => g.check(r));
      }),
      `${d}: все цели углубления достижимы эталоном`,
    );
    // решения углубления: у каждого варианта есть подпись и пояснение, лучший вариант существует
    L.problems
      .filter((p) => p.options)
      .forEach((p) => {
        const options = p.options as { v: string; label: string; note: string }[];
        assert(options.every((o) => o.label && o.note), `${d}: варианты решения «${p.key}» с подписью и пояснением`);
        (p.best || []).forEach((v) => assert(options.some((o) => o.v === v), `${d}: лучший вариант «${v}» есть среди вариантов «${p.key}»`));
      });
  });
});
