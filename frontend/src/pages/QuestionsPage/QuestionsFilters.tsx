import { useId } from 'react';
import { Box, FormControl, InputLabel, MenuItem, Select } from '@mui/material';
import type { Category } from '../../types';
import { DIFFICULTIES, DIFFICULTY_LABELS, getDifficultyColors } from '../../utils/difficulty';
import { useTokens } from '../../theme/tokens';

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
  showCategory?: boolean;
  showDifficulty?: boolean;
  showStatus?: boolean;
  showSort?: boolean;
  showSortDirection?: boolean;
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
  showCategory = true,
  showDifficulty = true,
  showStatus = true,
  showSort = true,
  showSortDirection = true,
}: QuestionsFiltersProps) => {
  const filterId = useId();
  const { mode } = useTokens();
  const statusValue = isCompleted === undefined ? 'all' : isCompleted ? 'completed' : 'uncompleted';

  return (
    <>
      {showCategory && <FormControl size="small" sx={controlSx}>
        <InputLabel id={`${filterId}-category`}>Категория</InputLabel>
        <Select
          labelId={`${filterId}-category`}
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
      </FormControl>}

      {showDifficulty && <FormControl size="small" sx={controlSx}>
        <InputLabel id={`${filterId}-difficulty`}>Сложность</InputLabel>
        <Select
          labelId={`${filterId}-difficulty`}
          label="Сложность"
          value={difficulty}
          onChange={(e) => onDifficultyChange(e.target.value)}
        >
          <MenuItem value="">Любая</MenuItem>
          {DIFFICULTIES.map((d) => (
            <MenuItem key={d} value={d}>
              <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Box component="span" sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: getDifficultyColors(d, mode).fg }} />
                {DIFFICULTY_LABELS[d]}
              </Box>
            </MenuItem>
          ))}
        </Select>
      </FormControl>}

      {showStatus && <FormControl size="small" sx={controlSx}>
        <InputLabel id={`${filterId}-status`}>Статус</InputLabel>
        <Select
          labelId={`${filterId}-status`}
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
      </FormControl>}

      {showSort && <FormControl size="small" sx={controlSx}>
        <InputLabel id={`${filterId}-sort`}>Сортировка</InputLabel>
        <Select
          labelId={`${filterId}-sort`}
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
      </FormControl>}

      {showSort && showSortDirection && <FormControl size="small" sx={{ minWidth: { xs: '100%', md: 150 } }}>
        <InputLabel id={`${filterId}-sortdir`}>Порядок</InputLabel>
        <Select
          labelId={`${filterId}-sortdir`}
          label="Порядок"
          value={sortDir}
          onChange={(e) => onSortDirChange(e.target.value)}
        >
          <MenuItem value="desc">По убыванию</MenuItem>
          <MenuItem value="asc">По возрастанию</MenuItem>
        </Select>
      </FormControl>}
    </>
  );
};
