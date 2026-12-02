import { useMemo, useState } from 'react';
import { Autocomplete, CircularProgress, TextField } from '@mui/material';
import { useCompanySearch, useDebouncedValue } from '../../../queries/admin';
import type { QuestionCompany } from '../../../types';

type Option = Pick<QuestionCompany, 'id' | 'name'>;

interface CompanyPickerProps {
  /** id привязанных компаний (источник истины — форма). */
  value: string[];
  onChange: (ids: string[]) => void;
  /** Компании из загруженного вопроса: по ним показываем имена уже привязанных. */
  linked: Option[];
}

/** Мультивыбор компаний с серверным поиском (`GET /companies/?q=…&limit=20`, debounce 300 мс). */
export const CompanyPicker = ({ value, onChange, linked }: CompanyPickerProps) => {
  const [input, setInput] = useState('');
  const [picked, setPicked] = useState<Option[]>([]);
  const debounced = useDebouncedValue(input, 300);
  const search = useCompanySearch(debounced);

  const options = useMemo(() => {
    const map = new Map<string, Option>();
    [...linked, ...picked, ...(search.data ?? [])].forEach((company) => map.set(company.id, { id: company.id, name: company.name }));
    return map;
  }, [linked, picked, search.data]);

  const selected = value.map((id) => options.get(id) ?? { id, name: id });

  return (
    <Autocomplete<Option, true>
      multiple
      fullWidth
      filterOptions={(opts) => opts}
      options={[...selected, ...(search.data ?? []).filter((s) => !value.includes(s.id))]}
      getOptionLabel={(company) => company.name}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      value={selected}
      loading={search.isFetching}
      onInputChange={(_, text, reason) => {
        if (reason !== 'reset') setInput(text);
      }}
      onChange={(_, next) => {
        setPicked((prev) => [...prev, ...next]);
        onChange(next.map((company) => company.id));
      }}
      noOptionsText="Компании не найдены"
      loadingText="Загрузка…"
      renderInput={(params) => (
        <TextField
          {...params}
          label="Компании (необязательно)"
          helperText="Где встречался вопрос. Начните вводить название для поиска"
          slotProps={{
            input: {
              ...params.InputProps,
              endAdornment: (
                <>
                  {search.isFetching ? <CircularProgress color="inherit" size={16} /> : null}
                  {params.InputProps.endAdornment}
                </>
              ),
            },
          }}
        />
      )}
    />
  );
};
