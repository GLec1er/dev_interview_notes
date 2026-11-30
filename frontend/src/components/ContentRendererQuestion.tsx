import React from 'react';
import { ContentRenderer } from './ContentRenderer';
import type { ContentBlock } from '../types';

interface ContentRendererQuestionProps {
  blocks: ContentBlock[];
}

export const ContentRendererQuestion: React.FC<ContentRendererQuestionProps> = ({ blocks }) => (
  <ContentRenderer blocks={blocks} />
);
