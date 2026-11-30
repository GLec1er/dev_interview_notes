import { BusinessOutlined, FavoriteBorder, ListAlt, MapOutlined } from '@mui/icons-material';

export const NAV_ITEMS = [
  { label: 'Вопросы', to: '/questions', icon: ListAlt },
  { label: 'Компании', to: '/companies', icon: BusinessOutlined },
  { label: 'Роадмапы', to: '/roadmap', icon: MapOutlined },
  { label: 'Избранное', to: '/favorites', icon: FavoriteBorder },
];

export const getInitials = (first?: string, last?: string, email?: string) => {
  const s = `${first?.[0] ?? ''}${last?.[0] ?? ''}`.trim();
  return (s || email?.[0] || '?').toUpperCase();
};
