import { useEffect, useRef } from 'react';
import { Box } from '@mui/material';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { fonts, palettes, radius, useTokens, type Palette, type ThemeMode } from '../../theme/tokens';

/**
 * Редактор кода (CodeMirror 6). Грузится отдельным чанком только при открытии задачи:
 * в начальный бандл не попадает. Грамматика языка — ещё один чанк (langPython / langSql),
 * так что SQL-задача не тянет Python и наоборот. Цвета подсветки — как у блоков кода сайта.
 */

export type EditorLang = 'python' | 'sql';

const LANGUAGES: Record<EditorLang, () => Promise<Extension>> = {
  python: () => import('./langPython').then((m) => m.default),
  sql: () => import('./langSql').then((m) => m.default),
};

const INDENT: Record<EditorLang, string> = { python: '    ', sql: '  ' };

const SYNTAX: Record<ThemeMode, Record<string, string>> = {
  dark: { keyword: '#c678dd', string: '#98c379', number: '#d19a66', fn: '#61afef', comment: '#7f848e', op: '#56b6c2', cls: '#e5c07b', bool: '#d19a66' },
  light: { keyword: '#a626a4', string: '#50a14f', number: '#986801', fn: '#4078f2', comment: '#8e8f96', op: '#0184bc', cls: '#c18401', bool: '#986801' },
};

const highlight = (mode: ThemeMode) => {
  const s = SYNTAX[mode];
  return syntaxHighlighting(
    HighlightStyle.define([
      { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword, t.operatorKeyword], color: s.keyword },
      { tag: [t.string, t.special(t.string)], color: s.string },
      { tag: [t.number], color: s.number },
      { tag: [t.bool, t.null, t.self], color: s.bool },
      { tag: [t.function(t.definition(t.variableName)), t.function(t.variableName)], color: s.fn },
      { tag: [t.className, t.definition(t.className)], color: s.cls },
      { tag: [t.comment, t.lineComment], color: s.comment, fontStyle: 'italic' },
      { tag: [t.operator, t.compareOperator, t.arithmeticOperator], color: s.op },
      // SQL: типы (int, text) и встроенные функции (count, avg)
      { tag: [t.typeName], color: s.cls },
      { tag: [t.standard(t.name)], color: s.fn },
    ]),
  );
};

const chrome = (c: Palette, mode: ThemeMode) =>
  EditorView.theme(
    {
      '&': { backgroundColor: c.codeBg, color: c.text, fontSize: '14px', borderRadius: `${radius.lg}px` },
      '&.cm-focused': { outline: `2px solid ${c.accentBorder}`, outlineOffset: '-1px' },
      '.cm-scroller': { fontFamily: fonts.mono, lineHeight: 1.6, minHeight: '220px', maxHeight: '480px', overflow: 'auto' },
      '.cm-content': { padding: '12px 0', caretColor: c.accent },
      '.cm-cursor': { borderLeftColor: c.accent, borderLeftWidth: '2px' },
      '.cm-gutters': { backgroundColor: c.codeBg, color: c.textSubtle, border: 'none', paddingLeft: '4px' },
      '.cm-activeLine': { backgroundColor: mode === 'dark' ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)' },
      '.cm-activeLineGutter': { backgroundColor: 'transparent', color: c.textMuted },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: c.accentSoft },
      '.cm-matchingBracket': { backgroundColor: c.accentSoft, outline: `1px solid ${c.accentBorder}` },
      '@media (max-width: 600px)': { '&': { fontSize: '13px' } },
    },
    { dark: mode === 'dark' },
  );

export interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Ctrl/Cmd + Enter. */
  onRun?: () => void;
  readOnly?: boolean;
  ariaLabel?: string;
  lang?: EditorLang;
}

const CodeEditor = ({ value, onChange, onRun, readOnly = false, ariaLabel = 'Редактор кода', lang = 'python' }: CodeEditorProps) => {
  const { mode } = useTokens();
  // палитра по режиму — стабильная ссылка, тема редактора перестраивается только при смене режима
  const c = palettes[mode];
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const theme = useRef(new Compartment());
  const editable = useRef(new Compartment());
  const language = useRef(new Compartment());
  // Колбэки меняются на каждом рендере: редактор зовёт актуальные через ref
  const handlers = useRef({ onChange, onRun });
  useEffect(() => {
    handlers.current = { onChange, onRun };
  });

  useEffect(() => {
    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
        history(),
        indentOnInput(),
        bracketMatching(),
        indentUnit.of(INDENT[lang]),
        EditorState.tabSize.of(4),
        language.current.of([]),
        keymap.of([
          { key: 'Mod-Enter', run: () => (handlers.current.onRun?.(), true) },
          ...defaultKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        EditorView.contentAttributes.of({ 'aria-label': ariaLabel, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) handlers.current.onChange(u.state.doc.toString());
        }),
        theme.current.of([chrome(c, mode), highlight(mode)]),
        editable.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
      ],
    });
    view.current = new EditorView({ state, parent: host.current! });
    return () => {
      view.current?.destroy();
      view.current = null;
    };
    // Редактор создаётся один раз; тема, режим и текст обновляются эффектами ниже
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Грамматика приезжает своим чанком: до этого текст без подсветки, но редактировать уже можно
  useEffect(() => {
    let alive = true;
    LANGUAGES[lang]()
      .then((ext) => alive && view.current?.dispatch({ effects: language.current.reconfigure(ext) }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [lang]);

  useEffect(() => {
    view.current?.dispatch({ effects: theme.current.reconfigure([chrome(c, mode), highlight(mode)]) });
  }, [c, mode]);

  useEffect(() => {
    view.current?.dispatch({ effects: editable.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]) });
  }, [readOnly]);

  // Текст поменяли снаружи («Сброс»): заменяем документ, не трогая историю правок
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [value]);

  return <Box ref={host} sx={{ border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, overflow: 'hidden' }} />;
};

export default CodeEditor;
