import { useEffect, useState } from 'react';
import { Autocomplete, Box, TextField, Typography } from '@mui/material';
import { DifficultyChip } from '../../ui';
import { useQuestionSearch } from '../../../queries/admin';
import type { Question } from '../../../types';

interface QuestionPickerProps {
  value: Question | null;
  onChange: (question: Question | null) => void;
}

/** Выбор вопроса серверным поиском (`q`, limit 20) с debounce: весь список вопросов не грузится. */
export const QuestionPicker = ({ value, onChange }: QuestionPickerProps) => {
  const [input, setInput] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);
  const search = useQuestionSearch(debounced);
  const options = search.data ?? [];

  return (
    <Autocomplete
      options={options}
      value={value}
      inputValue={input}
      onInputChange={(_, next, reason) => {
        if (reason !== 'reset') setInput(next);
      }}
      loading={search.isFetching}
      onChange={(_, question) => onChange(question)}
      filterOptions={(opts) => opts}
      getOptionLabel={(question) => question.title}
      isOptionEqualToValue={(option, selected) => option.id === selected.id}
      noOptionsText={search.isError ? 'Не удалось выполнить поиск' : 'Ничего не найдено'}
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
};
