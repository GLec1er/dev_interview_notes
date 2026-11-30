import { Box, FormControl, InputLabel, MenuItem, Select } from '@mui/material';
import type { Category } from '../../types';
import { DIFFICULTIES, DIFFICULTY_LABELS } from '../../utils/difficulty';

const SORT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'updated_at', label: 'Дата обновления' },
  { value: 'created_at', label: 'Дата создания' },
  { value: 'title', label: 'Название' },
  { value: 'difficulty', label: 'Сложность' },
];

export const DEFAULT_SORT_BY = 'updated_at';
export const DEFAULT_SORT_DIR = 'desc';

const controlSx = { minWidth: { xs: '100%', md: 160 } };

interface QuestionsFiltersProps {
  categoryId: string;
  onCategoryChange: (value: string) => void;
  difficulty: string;
  onDifficultyChange: (value: string) => void;
  isCompleted: boolean | undefined;
  onCompletedChange: (value: boolean | undefined) => void;
  sortBy: string;
  onSortByChange: (value: string) => void;
  sortDir: string;
  onSortDirChange: (value: string) => void;
  categories: Category[];
  isLoadingCategories: boolean;
}

export const QuestionsFilters = ({
  categoryId,
  onCategoryChange,
  difficulty,
  onDifficultyChange,
  isCompleted,
  onCompletedChange,
  sortBy,
  onSortByChange,
  sortDir,
  onSortDirChange,
  categories,
  isLoadingCategories,
}: QuestionsFiltersProps) => {
  const statusValue = isCompleted === undefined ? 'all' : isCompleted ? 'completed' : 'uncompleted';

  return (
    <>
      <FormControl size="small" sx={controlSx}>
        <InputLabel id="questions-category-label">Категория</InputLabel>
        <Select
          labelId="questions-category-label"
          label="Категория"
          value={categoryId}
          onChange={(e) => onCategoryChange(e.target.value)}
          disabled={isLoadingCategories}
        >
          <MenuItem value="">Все категории</MenuItem>
          {categories.map((category) => (
            <MenuItem key={category.id} value={category.id}>
              <Box component="span" sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, width: '100%' }}>
                {category.name}
                {typeof category.question_count === 'number' && (
                  <Box component="span" sx={{ color: 'text.secondary' }}>
                    {category.question_count}
                  </Box>
                )}
              </Box>
            </MenuItem>
          ))}
        </Select>
      </FormControl>

      <FormControl size="small" sx={controlSx}>
        <InputLabel id="questions-difficulty-label">Сложность</InputLabel>
        <Select
          labelId="questions-difficulty-label"
          label="Сложность"
          value={difficulty}
          onChange={(e) => onDifficultyChange(e.target.value)}
        >
          <MenuItem value="">Любая</MenuItem>
          {DIFFICULTIES.map((d) => (
            <MenuItem key={d} value={d}>
              {DIFFICULTY_LABELS[d]}
            </MenuItem>
          ))}
        </Select>
      </FormControl>

      <FormControl size="small" sx={controlSx}>
        <InputLabel id="questions-status-label">Статус</InputLabel>
        <Select
          labelId="questions-status-label"
          label="Статус"
          value={statusValue}
          onChange={(e) => {
            const v = e.target.value;
            onCompletedChange(v === 'all' ? undefined : v === 'completed');
          }}
        >
          <MenuItem value="all">Все</MenuItem>
          <MenuItem value="completed">Выполненные</MenuItem>
          <MenuItem value="uncompleted">Невыполненные</MenuItem>
        </Select>
      </FormControl>

      <FormControl size="small" sx={controlSx}>
        <InputLabel id="questions-sort-label">Сортировка</InputLabel>
        <Select
          labelId="questions-sort-label"
          label="Сортировка"
          value={sortBy}
          onChange={(e) => onSortByChange(e.target.value)}
        >
          {SORT_OPTIONS.map((option) => (
            <MenuItem key={option.value} value={option.value}>
              {option.label}
            </MenuItem>
          ))}
        </Select>
      </FormControl>

      <FormControl size="small" sx={{ minWidth: { xs: '100%', md: 150 } }}>
        <InputLabel id="questions-sortdir-label">Порядок</InputLabel>
        <Select
          labelId="questions-sortdir-label"
          label="Порядок"
          value={sortDir}
          onChange={(e) => onSortDirChange(e.target.value)}
        >
          <MenuItem value="desc">По убыванию</MenuItem>
          <MenuItem value="asc">По возрастанию</MenuItem>
        </Select>
      </FormControl>
    </>
  );
};
