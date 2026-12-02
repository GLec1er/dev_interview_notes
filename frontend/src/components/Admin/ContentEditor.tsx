import React, { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  FormControl,
  IconButton,
  InputLabel,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  Add as AddIcon,
  ArrowDownward as DownIcon,
  ArrowUpward as UpIcon,
  Code as CodeIcon,
  Delete as DeleteIcon,
  Image as ImageIcon,
  Info as InfoIcon,
  TextFields as TextIcon,
  Title as TitleIcon,
  Warning as WarningIcon,
} from '@mui/icons-material';
import { fonts, radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { ContentBlock, ContentType, ProgrammingLanguage } from '../../types';

interface ContentEditorProps {
  content: ContentBlock[];
  onChange: (content: ContentBlock[]) => void;
  maxHeight?: string;
}

const BLOCK_TYPES: { type: ContentType; label: string; icon: React.ReactElement }[] = [
  { type: 'heading', label: 'Заголовок', icon: <TitleIcon fontSize="small" /> },
  { type: 'paragraph', label: 'Абзац', icon: <TextIcon fontSize="small" /> },
  { type: 'code', label: 'Код', icon: <CodeIcon fontSize="small" /> },
  { type: 'info', label: 'Инфо', icon: <InfoIcon fontSize="small" /> },
  { type: 'warning', label: 'Предупреждение', icon: <WarningIcon fontSize="small" /> },
  { type: 'image', label: 'Изображение', icon: <ImageIcon fontSize="small" /> },
];

const LANGUAGES: { value: string; label: string }[] = [
  { value: 'python', label: 'Python' },
  { value: 'sql', label: 'SQL' },
  { value: 'bash', label: 'Bash' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'json', label: 'JSON' },
  { value: 'yaml', label: 'YAML' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'text', label: 'Простой текст' },
  { value: 'other', label: 'Другой' },
];

export const ContentEditor: React.FC<ContentEditorProps> = ({
  content,
  onChange,
  maxHeight = '500px',
}) => {
  const { c } = useTokens();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  const addBlock = (type: ContentType) => {
    const newBlock: ContentBlock = {
      type,
      data: type === 'code' ? { language: 'python', code: '' } : {},
      order: content.length,
    };
    onChange([...content, newBlock]);
  };

  const updateBlock = (index: number, updates: Partial<ContentBlock>) => {
    const newContent = [...content];
    const block = newContent[index];

    // Создаем глубокую копию блока
    const updatedBlock = JSON.parse(JSON.stringify(block));

    // Обновляем блок
    if (updates.data) {
      // Сохраняем существующие поля data и добавляем/обновляем новые
      updatedBlock.data = {
        ...(updatedBlock.data || {}),
        ...updates.data,
      };
    }

    // Обновляем другие поля блока
    Object.keys(updates).forEach((key) => {
      if (key !== 'data') {
        (updatedBlock as unknown as Record<string, unknown>)[key] = (updates as Record<string, unknown>)[key];
      }
    });

    newContent[index] = updatedBlock;
    onChange(newContent);
  };

  const removeBlock = (index: number) => {
    const newContent = content.filter((_, i) => i !== index);
    // Обновляем порядок
    newContent.forEach((block, i) => {
      block.order = i;
    });
    onChange(newContent);
  };

  const moveBlock = (fromIndex: number, toIndex: number) => {
    const newContent = [...content];
    const [movedBlock] = newContent.splice(fromIndex, 1);
    newContent.splice(toIndex, 0, movedBlock);
    // Обновляем порядок
    newContent.forEach((block, i) => {
      block.order = i;
    });
    onChange(newContent);
  };

  const getBlockColor = (type: ContentType) => {
    switch (type) {
      case 'heading':
        return c.text;
      case 'paragraph':
        return c.textMuted;
      case 'code':
        return c.danger;
      case 'info':
        return c.info;
      case 'warning':
        return c.warning;
      case 'image':
        return c.accent;
      default:
        return c.textMuted;
    }
  };

  const getBlockMeta = (type: ContentType) => BLOCK_TYPES.find((b) => b.type === type);

  const handleCodeLanguageChange = (index: number, language: ProgrammingLanguage) => {
    const block = content[index];
    updateBlock(index, {
      data: {
        ...(block.data || {}),
        language: language,
        // Сохраняем существующий код
        code: block.data?.code || '',
      },
    });
  };

  const handleCodeChange = (index: number, code: string) => {
    const block = content[index];
    updateBlock(index, {
      data: {
        ...(block.data || {}),
        code: code,
        // Сохраняем существующий язык
        language: block.data?.language || 'python',
      },
    });
  };

  const handleTextChange = (index: number, text: string, field: 'text' | 'content' = 'text') => {
    const block = content[index];
    updateBlock(index, {
      data: {
        ...(block.data || {}),
        [field]: text,
      },
    });
  };

  const handleImageChange = (index: number, field: 'url' | 'alt', value: string) => {
    const block = content[index];
    updateBlock(index, {
      data: {
        ...(block.data || {}),
        [field]: value,
      },
    });
  };

  const renderBlockEditor = (block: ContentBlock, index: number) => {
    switch (block.type) {
      case 'heading':
        return (
          <TextField
            fullWidth
            label="Текст заголовка"
            value={block.data?.text || ''}
            onChange={(e) => handleTextChange(index, e.target.value)}
          />
        );
      case 'paragraph':
        return (
          <TextField
            fullWidth
            label="Текст абзаца"
            value={block.data?.text || ''}
            onChange={(e) => handleTextChange(index, e.target.value)}
            multiline
            rows={3}
          />
        );
      case 'code': {
        const lines = block.data?.code?.split('\n').length || 0;
        return (
          <Stack spacing={1}>
            <FormControl fullWidth size="small">
              <InputLabel>Язык программирования</InputLabel>
              <Select
                value={block.data?.language || 'python'}
                label="Язык программирования"
                onChange={(e) => handleCodeLanguageChange(index, e.target.value as ProgrammingLanguage)}
              >
                {LANGUAGES.map((lang) => (
                  <MenuItem key={lang.value} value={lang.value}>
                    {lang.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              fullWidth
              label="Код"
              value={block.data?.code || ''}
              onChange={(e) => handleCodeChange(index, e.target.value)}
              multiline
              rows={6}
              slotProps={{
                htmlInput: {
                  style: { fontFamily: fonts.mono, fontSize: '0.875rem' },
                },
              }}
            />
            <Typography variant="caption" color="text.secondary">
              {lines} {plural(lines, ['строка', 'строки', 'строк'])}
            </Typography>
          </Stack>
        );
      }
      case 'info':
      case 'warning':
        return (
          <TextField
            fullWidth
            label={`Текст блока «${getBlockMeta(block.type)?.label ?? block.type}»`}
            value={block.data?.text || ''}
            onChange={(e) => handleTextChange(index, e.target.value)}
            multiline
            rows={2}
          />
        );
      case 'image':
        return (
          <Stack spacing={1}>
            <TextField
              fullWidth
              label="URL изображения"
              value={block.data?.url || ''}
              onChange={(e) => handleImageChange(index, 'url', e.target.value)}
              placeholder="https://example.com/image.jpg"
            />
            <TextField
              fullWidth
              label="Подпись (alt)"
              value={block.data?.alt || ''}
              onChange={(e) => handleImageChange(index, 'alt', e.target.value)}
              placeholder="Описание изображения"
            />
            {block.data?.url && (
              <Box sx={{ mt: 1, textAlign: 'center' }}>
                <img
                  src={block.data.url}
                  loading="lazy"
                  decoding="async"
                  alt={block.data.alt || 'Предпросмотр'}
                  style={{
                    maxWidth: '100%',
                    maxHeight: 200,
                    borderRadius: radius.sm,
                    border: `1px solid ${c.border}`,
                  }}
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                  }}
                />
                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
                  Предпросмотр изображения
                </Typography>
              </Box>
            )}
          </Stack>
        );
      default:
        return null;
    }
  };

  return (
    <Box>
      <Button
        variant="outlined"
        startIcon={<AddIcon />}
        onClick={(e) => setMenuAnchor(e.currentTarget)}
        sx={{ mb: 2 }}
      >
        Добавить блок
      </Button>
      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
        {BLOCK_TYPES.map(({ type, label, icon }) => (
          <MenuItem
            key={type}
            onClick={() => {
              addBlock(type);
              setMenuAnchor(null);
            }}
          >
            <ListItemIcon>{icon}</ListItemIcon>
            <ListItemText>{label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>

      <Box sx={{ maxHeight, overflow: 'auto' }}>
        {content.length === 0 ? (
          <Box
            sx={{
              textAlign: 'center',
              py: 6,
              border: `1px dashed ${c.border}`,
              borderRadius: `${radius.lg}px`,
            }}
          >
            <Typography variant="body1" color="text.secondary" sx={{ mb: 0.5 }}>
              Пока нет блоков контента
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Добавьте первый блок кнопкой «Добавить блок»
            </Typography>
          </Box>
        ) : (
          <Stack spacing={1.5}>
            {content.map((block, index) => {
              const color = getBlockColor(block.type);
              const meta = getBlockMeta(block.type);
              return (
                <Box
                  key={index}
                  sx={{
                    border: `1px solid ${c.border}`,
                    borderRadius: `${radius.md}px`,
                    backgroundColor: c.surface,
                    p: 2,
                  }}
                >
                  <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
                    <Chip
                      size="small"
                      icon={meta?.icon}
                      label={meta?.label ?? block.type}
                      sx={{
                        color,
                        backgroundColor: alpha(color, 0.1),
                        borderColor: alpha(color, 0.3),
                        '& .MuiChip-icon': { color },
                      }}
                    />
                    <Typography variant="caption" color="text.secondary">
                      #{index + 1}
                    </Typography>
                    {block.type === 'code' && block.data?.language && (
                      <Chip
                        size="small"
                        label={block.data.language}
                        sx={{
                          color: c.accent,
                          backgroundColor: c.accentSoft,
                          borderColor: c.accentBorder,
                          textTransform: 'capitalize',
                        }}
                      />
                    )}
                    <Box sx={{ flexGrow: 1 }} />
                    <Tooltip title="Переместить выше">
                      <span>
                        <IconButton
                          size="small"
                          disabled={index === 0}
                          onClick={() => moveBlock(index, index - 1)}
                          aria-label="Переместить блок выше"
                        >
                          <UpIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title="Переместить ниже">
                      <span>
                        <IconButton
                          size="small"
                          disabled={index === content.length - 1}
                          onClick={() => moveBlock(index, index + 1)}
                          aria-label="Переместить блок ниже"
                        >
                          <DownIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title="Удалить блок">
                      <IconButton
                        size="small"
                        onClick={() => removeBlock(index)}
                        aria-label="Удалить блок"
                        sx={{ color: c.danger }}
                      >
                        <DeleteIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    </Tooltip>
                  </Stack>

                  {renderBlockEditor(block, index)}
                </Box>
              );
            })}
          </Stack>
        )}
      </Box>

      {content.length > 0 && (
        <Box sx={{ mt: 2, pt: 2, borderTop: `1px solid ${c.border}` }}>
          <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap>
            <Typography variant="caption" color="text.secondary">
              Всего блоков: <strong>{content.length}</strong>
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {Array.from(new Set(content.map((b) => b.type))).map((type) => {
                const color = getBlockColor(type);
                return (
                  <Chip
                    key={type}
                    size="small"
                    label={`${getBlockMeta(type)?.label ?? type}: ${content.filter((b) => b.type === type).length}`}
                    sx={{
                      color,
                      backgroundColor: alpha(color, 0.1),
                      borderColor: alpha(color, 0.3),
                    }}
                  />
                );
              })}
            </Stack>
          </Stack>
        </Box>
      )}
    </Box>
  );
};
