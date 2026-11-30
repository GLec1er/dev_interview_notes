import { Box, Button, MenuItem, Select, Stack, Typography } from '@mui/material';
import { SearchInput } from '../../components/ui';
import { plural } from '../../utils/difficulty';

interface RoadmapFiltersProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  profession: string;
  onProfessionChange: (value: string) => void;
  professions: string[];
  resultCount: number;
  onReset: () => void;
}

export const RoadmapFilters = ({
  searchQuery,
  onSearchChange,
  profession,
  onProfessionChange,
  professions,
  resultCount,
  onReset,
}: RoadmapFiltersProps) => {
  const hasActiveFilters = Boolean(searchQuery || profession);

  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1.5}
      alignItems={{ xs: 'stretch', sm: 'center' }}
      sx={{ mb: 3 }}
    >
      <Box sx={{ flex: { sm: '1 1 280px' }, minWidth: 0, maxWidth: { sm: 420 } }}>
        <SearchInput value={searchQuery} onChange={onSearchChange} placeholder="Поиск по названию или профессии" />
      </Box>
      <Select
        size="small"
        value={profession}
        onChange={(e) => onProfessionChange(e.target.value)}
        displayEmpty
        inputProps={{ 'aria-label': 'Профессия' }}
        renderValue={(value) =>
          value ? (
            value
          ) : (
            <Box component="span" sx={{ color: 'text.secondary' }}>
              Все профессии
            </Box>
          )
        }
        sx={{ minWidth: { sm: 220 }, minHeight: 40 }}
      >
        <MenuItem value="">Все профессии</MenuItem>
        {professions.map((item) => (
          <MenuItem key={item} value={item}>
            {item}
          </MenuItem>
        ))}
      </Select>
      <Stack
        direction="row"
        spacing={1}
        alignItems="center"
        justifyContent={{ xs: 'space-between', sm: 'flex-end' }}
        sx={{ flex: { sm: 1 }, minHeight: 36 }}
      >
        <Typography variant="body2" color="text.secondary">
          {resultCount} {plural(resultCount, ['роадмап', 'роадмапа', 'роадмапов'])}
        </Typography>
        {hasActiveFilters && (
          <Button variant="text" onClick={onReset}>
            Сбросить
          </Button>
        )}
      </Stack>
    </Stack>
  );
};
