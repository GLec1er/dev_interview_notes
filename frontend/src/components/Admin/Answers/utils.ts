import type { ContentBlock } from '../../../types';

export const getContentPreview = (content: ContentBlock[]) => {
  if (!content || content.length === 0) return 'Нет содержимого';

  const firstBlock = content[0];
  switch (firstBlock.type) {
    case 'heading':
    case 'paragraph':
    case 'info':
    case 'warning':
      return firstBlock.data?.text?.substring(0, 150) || 'Нет текста';
    case 'code':
      return `Блок кода (${firstBlock.data?.language || 'text'})`;
    case 'image':
      return `Изображение: ${firstBlock.data?.alt || firstBlock.data?.url || 'без описания'}`;
    default:
      return 'Неизвестный тип блока';
  }
};

export const formatAnswerDate = (value?: string) => {
  const date = new Date(value || '');
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('ru-RU');
};
