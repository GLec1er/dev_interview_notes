import type { ContentSource } from '../../types';

/** Запись импортирована из content/: API отвечает 409 на правку и удаление. */
export const isContentManaged = (item?: { source?: ContentSource } | null) => item?.source === 'content';

export const CONTENT_MANAGED_HINT = 'Запись управляется каталогом content/: правьте YAML в репозитории';

/** Подсказка для отключённых кнопок правки у записей из content/. */
export const editHint = (managed: boolean, title: string) => (managed ? CONTENT_MANAGED_HINT : title);
