import { useState } from 'react';
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { ChevronRight as ChevronIcon, Map as MapIcon } from '@mui/icons-material';
import type { RoadmapListResponse } from '../../../services/roadmapService';
import { plural } from '../../../utils/difficulty';
import { EmptyState, SearchInput } from '../../ui';
import { SectionHeader, StatusChip } from '../common';

const COLUMNS = 6;

interface RoadmapSelectProps {
  roadmaps: RoadmapListResponse[];
  isLoading: boolean;
  error: string | null;
  onSelectRoadmap: (roadmap: RoadmapListResponse) => void;
}

export const RoadmapSelect = ({ roadmaps, isLoading, error, onSelectRoadmap }: RoadmapSelectProps) => {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredRoadmaps = roadmaps.filter(
    (roadmap) =>
      roadmap.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      roadmap.profession.toLowerCase().includes(searchQuery.toLowerCase()) ||
      roadmap.description?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      false,
  );

  const renderBody = () => {
    if (isLoading) {
      return (
        <TableRow>
          <TableCell colSpan={COLUMNS} align="center" sx={{ py: 6 }}>
            <CircularProgress size={24} />
          </TableCell>
        </TableRow>
      );
    }
    if (filteredRoadmaps.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={COLUMNS} sx={{ p: 2 }}>
            <EmptyState
              compact
              icon={<MapIcon />}
              title="Роадмапы не найдены"
              description={searchQuery ? 'Попробуйте изменить запрос.' : 'Сначала создайте роадмап в разделе «Роадмапы».'}
            />
          </TableCell>
        </TableRow>
      );
    }
    return filteredRoadmaps.map((roadmap) => (
      <TableRow
        key={roadmap.id}
        hover
        tabIndex={0}
        onClick={() => onSelectRoadmap(roadmap)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectRoadmap(roadmap);
          }
        }}
        sx={{ cursor: 'pointer', '&:focus-visible': { outline: 'none', backgroundColor: 'action.hover' } }}
      >
        <TableCell sx={{ maxWidth: { xs: 360, lg: 640 } }}>
          <Typography variant="body2" sx={{ fontWeight: 500 }}>
            {roadmap.title}
          </Typography>
          {roadmap.description && (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                mt: 0.25,
              }}
            >
              {roadmap.description}
            </Typography>
          )}
        </TableCell>
        <TableCell>
          <Chip label={roadmap.profession} size="small" />
        </TableCell>
        <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>{roadmap.items_count}</TableCell>
        <TableCell>
          <StatusChip active={roadmap.is_active} activeLabel="Активен" inactiveLabel="Неактивен" />
        </TableCell>
        <TableCell>
          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
            {new Date(roadmap.created_at).toLocaleDateString('ru-RU')}
          </Typography>
        </TableCell>
        <TableCell align="right" sx={{ color: 'text.secondary' }}>
          <ChevronIcon fontSize="small" sx={{ verticalAlign: 'middle' }} />
        </TableCell>
      </TableRow>
    ));
  };

  return (
    <Box>
      <SectionHeader
        title="Шаги роадмапов"
        count={
          isLoading
            ? undefined
            : `${roadmaps.length} ${plural(roadmaps.length, ['роадмап', 'роадмапа', 'роадмапов'])} · выберите роадмап, чтобы управлять его шагами`
        }
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <SearchInput
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Поиск по названию, профессии или описанию"
        sx={{ mb: 2 }}
      />

      <TableContainer>
        <Table size="small" sx={{ minWidth: 720 }}>
          <TableHead>
            <TableRow>
              <TableCell>Роадмап</TableCell>
              <TableCell>Профессия</TableCell>
              <TableCell>Шагов</TableCell>
              <TableCell>Статус</TableCell>
              <TableCell>Создан</TableCell>
              <TableCell align="right" sx={{ width: 48 }} aria-label="Открыть" />
            </TableRow>
          </TableHead>
          <TableBody>{renderBody()}</TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};
