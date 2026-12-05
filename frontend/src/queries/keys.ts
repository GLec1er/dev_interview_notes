/** Фабрика ключей React Query: все ключи в одном месте, инвалидация по префиксу. */
export const keys = {
  me: ['auth', 'me'] as const,
  progress: ['progress'] as const,
  stats: ['stats'] as const,
  aiReviewStatus: ['ai-review', 'status'] as const,
  access: ['access'] as const,
  billing: {
    all: ['billing'] as const,
    plans: ['billing', 'plans'] as const,
    payments: ['billing', 'payments'] as const,
    payment: (id: string) => ['billing', 'payment', id] as const,
  },
  categories: (opts: object = {}) => ['categories', opts] as const,
  questions: {
    all: ['questions'] as const,
    list: (filters: object) => ['questions', 'list', filters] as const,
    bySlug: (slug: string) => ['questions', 'slug', slug] as const,
    byId: (id: string) => ['questions', 'id', id] as const,
  },
  companies: {
    all: ['companies'] as const,
    list: (filters: object) => ['companies', 'list', filters] as const,
    one: (id: string) => ['companies', 'one', id] as const,
    questions: (id: string, opts: object = {}) => ['companies', 'questions', id, opts] as const,
  },
  favorites: (filters: object) => ['favorites', filters] as const,
  admin: (section: string, filters: object = {}) => ['admin', section, filters] as const,
};
