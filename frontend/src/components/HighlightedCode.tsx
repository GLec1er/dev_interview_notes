import React, { useEffect, useReducer } from 'react';
import { PrismLight as SyntaxHighlighter } from 'react-syntax-highlighter';
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python';
import sql from 'react-syntax-highlighter/dist/esm/languages/prism/sql';
import bash from 'react-syntax-highlighter/dist/esm/languages/prism/bash';
import markup from 'react-syntax-highlighter/dist/esm/languages/prism/markup';
import css from 'react-syntax-highlighter/dist/esm/languages/prism/css';
import json from 'react-syntax-highlighter/dist/esm/languages/prism/json';
import yaml from 'react-syntax-highlighter/dist/esm/languages/prism/yaml';
import markdown from 'react-syntax-highlighter/dist/esm/languages/prism/markdown';
import { fonts } from '../theme/tokens';
import type { ProgrammingLanguage } from '../types';

// Только используемые языки: полный Prism тянет ~300 грамматик (в т.ч. brainfuck)
SyntaxHighlighter.registerLanguage('python', python);
SyntaxHighlighter.registerLanguage('sql', sql);
SyntaxHighlighter.registerLanguage('bash', bash);
SyntaxHighlighter.registerLanguage('markup', markup);
SyntaxHighlighter.registerLanguage('css', css);
SyntaxHighlighter.registerLanguage('json', json);
SyntaxHighlighter.registerLanguage('yaml', yaml);
SyntaxHighlighter.registerLanguage('markdown', markdown);

type PrismStyle = Record<string, React.CSSProperties>;

// Темы подгружаются отдельными чанками и кэшируются на уровне модуля
const themeLoaders: Record<'dark' | 'light', () => Promise<PrismStyle>> = {
  dark: () => import('react-syntax-highlighter/dist/esm/styles/prism/one-dark').then((m) => m.default),
  light: () => import('react-syntax-highlighter/dist/esm/styles/prism/one-light').then((m) => m.default),
};
const themeCache: Partial<Record<'dark' | 'light', PrismStyle>> = {};

const LANGUAGE_ALIASES: Partial<Record<ProgrammingLanguage, string>> = { html: 'markup' };

interface HighlightedCodeProps {
  code: string;
  language: ProgrammingLanguage;
  mode: 'dark' | 'light';
  fontSize: string;
  padding: string;
  showLineNumbers: boolean;
  lineNumberColor: string;
}

const HighlightedCode: React.FC<HighlightedCodeProps> = ({
  code,
  language,
  mode,
  fontSize,
  padding,
  showLineNumbers,
  lineNumberColor,
}) => {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const style = themeCache[mode];

  useEffect(() => {
    if (themeCache[mode]) return;
    let cancelled = false;
    themeLoaders[mode]().then((loaded) => {
      themeCache[mode] = loaded;
      if (!cancelled) rerender();
    });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  if (!style) {
    return (
      <pre style={{ margin: 0, padding, fontSize, fontFamily: fonts.mono, lineHeight: 1.6 }}>
        <code>{code}</code>
      </pre>
    );
  }

  return (
    <SyntaxHighlighter
      language={LANGUAGE_ALIASES[language] ?? language}
      style={style}
      customStyle={{
        margin: 0,
        padding,
        background: 'transparent',
        fontSize,
        fontFamily: fonts.mono,
        lineHeight: 1.6,
      }}
      codeTagProps={{ style: { fontFamily: fonts.mono, background: 'transparent' } }}
      showLineNumbers={showLineNumbers}
      lineNumberStyle={{
        minWidth: '2.25em',
        paddingRight: '1em',
        color: lineNumberColor,
        fontFamily: fonts.mono,
        fontSize,
      }}
    >
      {code}
    </SyntaxHighlighter>
  );
};

export default HighlightedCode;
