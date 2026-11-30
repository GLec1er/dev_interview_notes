import { Autocomplete, Box, TextField, Typography } from '@mui/material';
import { DifficultyChip } from '../../ui';
import type { Question } from '../../../types';

interface QuestionPickerProps {
  questions: Question[];
  value: Question | null;
  loading: boolean;
  onChange: (questionId: string) => void;
}

export const QuestionPicker = ({ questions, value, loading, onChange }: QuestionPickerProps) => (
  <Autocomplete
    options={questions}
    value={value}
    loading={loading}
    onChange={(_, question) => onChange(question?.id ?? '')}
    getOptionLabel={(question) => question.title}
    isOptionEqualToValue={(option, selected) => option.id === selected.id}
    noOptionsText="Ничего не найдено"
    loadingText="Загрузка…"
    openText="Открыть"
    closeText="Закрыть"
    clearText="Очистить"
    fullWidth
    sx={{ flex: 1, minWidth: 0 }}
    renderOption={(props, question) => {
      const { key, ...optionProps } = props;
      return (
        <Box component="li" key={key} {...optionProps} sx={{ gap: 1.5, minHeight: 40 }}>
          <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }}>
            {question.title}
          </Typography>
          <DifficultyChip difficulty={question.difficulty} />
        </Box>
      );
    }}
    renderInput={(params) => <TextField {...params} label="Вопрос" placeholder="Начните вводить название" />}
  />
);
