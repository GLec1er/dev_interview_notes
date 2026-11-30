import { Button, MenuItem, Stack, TextField } from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { SearchInput } from '../../ui';
import { DIFFICULTIES, DIFFICULTY_LABELS, getDifficultyLabel } from '../../../utils/difficulty';
import type { Category } from '../../../types';

interface QuestionsToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  difficulty: string;
  onDifficultyChange: (value: string) => void;
  categoryId: string;
  onCategoryChange: (value: string) => void;
  categories: Category[];
  isLoadingCategories: boolean;
  canReset: boolean;
  onReset: () => void;
  onAdd: () => void;
}

const filterSx = { width: { xs: '100%', sm: 170 }, flexShrink: 0 };

export const QuestionsToolbar = ({
  search,
  onSearchChange,
  difficulty,
  onDifficultyChange,
  categoryId,
  onCategoryChange,
  categories,
  isLoadingCategories,
  canReset,
  onReset,
  onAdd,
}: QuestionsToolbarProps) => (
  <Stack
    direction={{ xs: 'column', md: 'row' }}
    spacing={1.5}
    alignItems={{ xs: 'stretch', md: 'center' }}
    sx={{ mb: 2 }}
  >
    <SearchInput
      value={search}
      onChange={onSearchChange}
      placeholder="Поиск по названию или slug"
      sx={{ flex: 1, minWidth: 0 }}
    />
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }}>
      <TextField
        select
        label="Сложность"
        value={difficulty}
        onChange={(e) => onDifficultyChange(e.target.value)}
        sx={filterSx}
        slotProps={{
          inputLabel: { shrink: true },
          select: {
            displayEmpty: true,
            renderValue: (selected) => (selected ? getDifficultyLabel(String(selected)) : 'Все'),
          },
        }}
      >
        <MenuItem value="">Все</MenuItem>
        {DIFFICULTIES.map((d) => (
          <MenuItem key={d} value={d}>
            {DIFFICULTY_LABELS[d]}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        label="Категория"
        value={categoryId}
        onChange={(e) => onCategoryChange(e.target.value)}
        disabled={isLoadingCategories}
        sx={filterSx}
        slotProps={{
          inputLabel: { shrink: true },
          select: {
            displayEmpty: true,
            renderValue: (selected) => {
              if (!selected) return 'Все категории';
              return categories.find((cat) => cat.id === selected)?.name || 'Неизвестная';
            },
          },
        }}
      >
        <MenuItem value="">Все категории</MenuItem>
        {categories.map((category) => (
          <MenuItem key={category.id} value={category.id}>
            {category.name}
          </MenuItem>
        ))}
      </TextField>
      <Button variant="text" onClick={onReset} disabled={!canReset} sx={{ minHeight: 36 }}>
        Сбросить
      </Button>
      <Button variant="contained" startIcon={<AddIcon />} onClick={onAdd} sx={{ minHeight: 36 }}>
        Добавить вопрос
      </Button>
    </Stack>
  </Stack>
);
