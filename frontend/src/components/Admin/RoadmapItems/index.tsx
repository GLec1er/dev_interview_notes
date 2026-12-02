import React, { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import { roadmapService } from '../../../services/roadmapService';
import type { RoadmapListResponse } from '../../../services/roadmapService';
import { ItemsManager } from './ItemsManager';
import { RoadmapSelect } from './RoadmapSelect';

export const AdminRoadmapItems: React.FC = () => {
  const [roadmaps, setRoadmaps] = useState<RoadmapListResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRoadmap, setSelectedRoadmap] = useState<RoadmapListResponse | null>(null);

  // state меняется только в колбэках запроса; ответ после размонтирования игнорируется
  useEffect(() => {
    let ignore = false;
    roadmapService
      .getAllRoadmaps()
      .then((data) => {
        if (ignore) return;
        setRoadmaps(data);
        setError(null);
      })
      .catch((err) => {
        if (ignore) return;
        console.error('Failed to load roadmaps:', err);
        setError('Не удалось загрузить роадмапы. Попробуйте ещё раз.');
      })
      .finally(() => !ignore && setIsLoading(false));
    return () => {
      ignore = true;
    };
  }, []);

  return (
    <Box>
      {selectedRoadmap ? (
        <ItemsManager key={selectedRoadmap.slug} roadmap={selectedRoadmap} onBack={() => setSelectedRoadmap(null)} />
      ) : (
        <RoadmapSelect roadmaps={roadmaps} isLoading={isLoading} error={error} onSelectRoadmap={setSelectedRoadmap} />
      )}
    </Box>
  );
};
