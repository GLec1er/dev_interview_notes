import { Fragment, useMemo, useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { ExpandMore } from '@mui/icons-material';
import { useTokens } from '../../theme/tokens';
import { descriptionBlocks, type DescBlock } from './format';

/** «**жирный**» из источника → <strong>, остальное как есть. */
const Inline = ({ text }: { text: string }) => (
  <>
    {text
      .split(/\*\*(.+?)\*\*/g)
      .map((part, i) =>
        i % 2 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>,
      )}
  </>
);

const PREVIEW_CHARS = 1600;

/** Первые блоки описания примерно на PREVIEW_CHARS символов. */
const preview = (blocks: DescBlock[]) => {
  let n = 0;
  const out: DescBlock[] = [];
  for (const b of blocks) {
    out.push(b);
    n += b.kind === 'list' ? b.items.join(' ').length : b.text.length;
    if (n >= PREVIEW_CHARS) break;
  }
  return out;
};

/** Описание вакансии с заголовками, абзацами и списками; длинное — свёрнуто. */
export const Description = ({ text }: { text: string }) => {
  const { c } = useTokens();
  const blocks = useMemo(() => descriptionBlocks(text), [text]);
  const short = useMemo(() => preview(blocks), [blocks]);
  const [expanded, setExpanded] = useState(false);
  const long = short.length < blocks.length;
  const shown = long && !expanded ? short : blocks;

  return (
    <Box>
      <Box
        sx={{
          position: 'relative',
          maxWidth: '78ch',
          color: c.text,
          '& p': { m: 0, mb: 1.5, fontSize: 15, lineHeight: 1.7, overflowWrap: 'anywhere' },
          '& h3': {
            m: 0,
            mt: 3,
            mb: 1,
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: c.accent,
          },
          '& > :first-child': { mt: 0 },
          '& ul': { m: 0, mb: 1.75, pl: 0, listStyle: 'none' },
          '& li': {
            position: 'relative',
            pl: 2.25,
            mb: 0.75,
            fontSize: 15,
            lineHeight: 1.65,
            overflowWrap: 'anywhere',
            '&::before': {
              content: '""',
              position: 'absolute',
              left: 4,
              top: '0.68em',
              width: 6,
              height: 6,
              borderRadius: '50%',
              backgroundColor: c.accent,
              opacity: 0.8,
            },
          },
          ...(long &&
            !expanded && {
              maxHeight: 520,
              overflow: 'hidden',
              '&::after': {
                content: '""',
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: 96,
                background: `linear-gradient(transparent, ${c.surface})`,
              },
            }),
        }}
      >
        {shown.map((b, i) =>
          b.kind === 'heading' ? (
            <Typography key={i} component="h3">
              {b.text}
            </Typography>
          ) : b.kind === 'list' ? (
            <ul key={i}>
              {b.items.map((item, j) => (
                <li key={j}>
                  <Inline text={item} />
                </li>
              ))}
            </ul>
          ) : (
            <p key={i}>
              <Inline text={b.text} />
            </p>
          ),
        )}
      </Box>
      {long && (
        <Button
          size="small"
          sx={{ mt: 1 }}
          onClick={() => setExpanded((v) => !v)}
          endIcon={<ExpandMore sx={{ transform: expanded ? 'rotate(180deg)' : 'none' }} />}
        >
          {expanded ? 'Свернуть' : 'Показать полностью'}
        </Button>
      )}
    </Box>
  );
};
