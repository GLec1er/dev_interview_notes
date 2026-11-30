import React, { useCallback, useEffect, useState } from 'react';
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

  const loadRoadmaps = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await roadmapService.getAllRoadmaps();
      setRoadmaps(data);
      setError(null);
    } catch (err) {
      console.error('Failed to load roadmaps:', err);
      setError('Не удалось загрузить роадмапы. Попробуйте ещё раз.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRoadmaps();
  }, [loadRoadmaps]);

  return (
    <Box>
      {selectedRoadmap ? (
        <ItemsManager roadmap={selectedRoadmap} onBack={() => setSelectedRoadmap(null)} />
      ) : (
        <RoadmapSelect roadmaps={roadmaps} isLoading={isLoading} error={error} onSelectRoadmap={setSelectedRoadmap} />
      )}
    </Box>
  );
};
