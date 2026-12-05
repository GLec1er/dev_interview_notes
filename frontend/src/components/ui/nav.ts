import { AccountTreeOutlined, BusinessOutlined, FavoriteBorder, ListAlt, MapOutlined, WorkOutline } from '@mui/icons-material';

export const NAV_ITEMS = [
  { label: 'Вопросы', to: '/questions', icon: ListAlt },
  { label: 'Компании', to: '/companies', icon: BusinessOutlined },
  { label: 'Роадмапы', to: '/roadmap', icon: MapOutlined },
  { label: 'System Design', to: '/system-design', icon: AccountTreeOutlined },
  { label: 'Избранное', to: '/favorites', icon: FavoriteBorder },
];

/** Платный раздел: в шапке появляется, только когда `GET /me/access` отдаёт `jobs.feed`. */
export const JOBS_NAV_ITEM = { label: 'Вакансии', to: '/jobs', icon: WorkOutline };

export const getInitials = (first?: string, last?: string, email?: string) => {
  const s = `${first?.[0] ?? ''}${last?.[0] ?? ''}`.trim();
  return (s || email?.[0] || '?').toUpperCase();
};
