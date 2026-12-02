/**
 * remark-плагин для контента InterviewBox. Без него CommonMark портит технический текст:
 *  - `__init__`, `__name__` превращает в жирный «init»/«name»;
 *  - `O(N*M) ... N*M` склеивает в курсив, потому что `*` внутри слова допустим по спецификации;
 *  - одиночные переводы строк схлопывает в пробел (авторы пишут абзацы построчно).
 * Плагин возвращает литералом разметку, которая стоит внутри слова или оборачивает одиночный идентификатор,
 * а мягкие переносы превращает в <br>.
 */
interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  position?: { start: { offset?: number }; end: { offset?: number } };
}

const isWordChar = (ch: string | undefined): boolean => !!ch && /[\p{L}\p{N}_]/u.test(ch);

const revertIfNeeded = (node: MdNode, source: string): MdNode[] | null => {
  if (node.type !== 'emphasis' && node.type !== 'strong') return null;
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start === undefined || end === undefined) return null;

  const len = node.type === 'strong' ? 2 : 1;
  const marker = source.slice(start, start + len);
  const closing = source.slice(end - len, end);
  const before = source[start - 1];
  const after = source[end];

  let revert = false;
  if (marker.startsWith('*')) {
    // *внутри*слова: N*M, a*b*c
    revert = isWordChar(before) || isWordChar(after);
  } else {
    // __identifier__ — dunder-имя, а не жирный текст
    const inner = source.slice(start + len, end - len);
    revert = node.type === 'strong' && /^[\p{L}\p{N}_]+$/u.test(inner);
  }
  if (!revert) return null;

  return [{ type: 'text', value: marker }, ...(node.children ?? []), { type: 'text', value: closing }];
};

const splitSoftBreaks = (node: MdNode): MdNode[] => {
  if (node.type !== 'text' || !node.value?.includes('\n')) return [node];
  const out: MdNode[] = [];
  node.value.split('\n').forEach((part, i) => {
    if (i > 0) out.push({ type: 'break' });
    if (part) out.push({ type: 'text', value: part });
  });
  return out;
};

const walk = (node: MdNode, source: string): void => {
  if (!node.children) return;
  const next: MdNode[] = [];
  for (const child of node.children) {
    walk(child, source);
    const reverted = revertIfNeeded(child, source);
    for (const item of reverted ?? [child]) next.push(...splitSoftBreaks(item));
  }
  node.children = next;
};

export const remarkSafeText = () => (tree: MdNode, file: { value: unknown }) => {
  walk(tree, String(file.value));
};
