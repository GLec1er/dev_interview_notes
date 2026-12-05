import { useState } from 'react';
import { Box, Stack } from '@mui/material';
import { useJobsAdmin } from '../../../queries/jobs';
import { SectionHeader } from '../common';
import { Overview } from './Overview';
import { Sources } from './Sources';
import type { ErrorKind } from './kinds';

export const AdminJobs = () => {
  const overview = useJobsAdmin();
  // Тип ошибки выбирается в сводке (чипы) или в фильтре таблицы источников
  const [kind, setKind] = useState<ErrorKind | ''>('');
  return (
    <Box>
      <SectionHeader title="Сбор вакансий" count="Источники и запуски парсера раздела «Вакансии»" />
      <Stack spacing={2.5}>
        <Overview kind={kind} onKind={setKind} />
        <Sources platforms={overview.data?.platforms ?? []} kinds={overview.data?.error_kinds ?? []} kind={kind} onKind={setKind} />
      </Stack>
    </Box>
  );
};
