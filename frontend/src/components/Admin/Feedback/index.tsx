import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  Link,
  Skeleton,
  Stack,
  Switch,
  TablePagination,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { DoneAll as ReadIcon, FeedbackOutlined as FeedbackIcon, MarkEmailUnreadOutlined as NotSentIcon } from '@mui/icons-material';
import { ADMIN_PAGE_SIZES } from '../../../queries/admin';
import { useAdminFeedback, useMarkFeedbackRead, type FeedbackEntry } from '../../../queries/adminLogs';
import { radius, useTokens } from '../../../theme/tokens';
import { plural } from '../../../utils/difficulty';
import { EmptyState } from '../../ui';
import { SectionHeader } from '../common';
import { formatFull, formatRelative } from '../Activity/format';

const TYPE_META: Record<string, { label: string; tone: 'danger' | 'accent' | 'muted' }> = {
  bug: { label: 'Ошибка', tone: 'danger' },
  suggestion: { label: 'Предложение', tone: 'accent' },
  feature: { label: 'Предложение', tone: 'accent' },
  general: { label: 'Общее', tone: 'muted' },
  other: { label: 'Другое', tone: 'muted' },
};

const FeedbackCard = ({
  item,
  onRead,
  marking,
  onOpenUser,
}: {
  item: FeedbackEntry;
  onRead: (id: string) => void;
  marking: boolean;
  onOpenUser?: (id: string) => void;
}) => {
  const { c } = useTokens();
  const [expanded, setExpanded] = useState(false);
  const meta = TYPE_META[item.feedback_type] ?? { label: item.feedback_type, tone: 'muted' as const };
  const color = meta.tone === 'danger' ? c.danger : meta.tone === 'accent' ? c.accent : c.textMuted;
  const unread = !item.read_at;
  const long = item.message.length > 240 || item.message.split('\n').length > 3;
  const userName = item.user_name || item.user_email || 'Удалённый пользователь';
  const userId = item.user_id;

  return (
    <Box
      component="article"
      aria-label={item.subject}
      data-unread={unread || undefined}
      sx={{
        p: { xs: 2, sm: 2.5 },
        border: `1px solid ${unread ? c.accentBorder : c.border}`,
        borderLeft: `3px solid ${unread ? c.accent : c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: unread ? c.accentSoft : c.surface,
      }}
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ sm: 'flex-start' }}>
        <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap" sx={{ minWidth: 0 }}>
          <Chip size="small" label={meta.label} sx={{ color, backgroundColor: alpha(color, 0.12), borderColor: alpha(color, 0.3) }} />
          <Typography variant="subtitle2" component="h3" sx={{ fontWeight: unread ? 700 : 600 }}>
            {item.subject}
          </Typography>
          {unread && <Chip size="small" label="Новый" color="primary" />}
        </Stack>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
          {!item.sent_at && (
            <Tooltip title="Письмо на почту не ушло (сбой SMTP) — отзыв сохранён только здесь">
              <Chip size="small" variant="outlined" icon={<NotSentIcon />} label="не отправлено на почту" sx={{ color: c.warning, '& .MuiChip-icon': { color: c.warning } }} />
            </Tooltip>
          )}
          <Tooltip title={formatFull(item.created_at)}>
            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
              {formatRelative(item.created_at)}
            </Typography>
          </Tooltip>
        </Stack>
      </Stack>

      <Typography
        variant="body2"
        sx={{
          mt: 1.25,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          ...(!expanded && { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }),
        }}
      >
        {item.message}
      </Typography>
      {long && (
        <Link component="button" type="button" variant="caption" onClick={() => setExpanded((v) => !v)} sx={{ mt: 0.5 }}>
          {expanded ? 'Свернуть' : 'Показать полностью'}
        </Link>
      )}

      <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ mt: 1.5 }}>
        <Box sx={{ minWidth: 0 }}>
          {userId && onOpenUser ? (
            <Link component="button" type="button" variant="body2" onClick={() => onOpenUser(userId)}>
              {userName}
            </Link>
          ) : (
            <Typography variant="body2" component="span">
              {userName}
            </Typography>
          )}
          {item.user_email && item.user_name && (
            <Typography variant="caption" color="text.secondary" component="span" sx={{ ml: 1 }}>
              {item.user_email}
            </Typography>
          )}
        </Box>
        {unread && (
          <Button size="small" variant="outlined" startIcon={<ReadIcon />} onClick={() => onRead(item.id)} disabled={marking}>
            Прочитано
          </Button>
        )}
      </Stack>
    </Box>
  );
};

interface AdminFeedbackProps {
  onOpenUser?: (userId: string) => void;
}

export const AdminFeedback: React.FC<AdminFeedbackProps> = ({ onOpenUser }) => {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(ADMIN_PAGE_SIZES[1]);
  const query = useAdminFeedback({ unread: unreadOnly, page, limit: pageSize });
  const markRead = useMarkFeedbackRead();
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  return (
    <Box>
      <SectionHeader
        title="Отзывы"
        count={query.data ? `${total} ${plural(total, ['отзыв', 'отзыва', 'отзывов'])}${unreadOnly ? ' без ответа' : ''}` : undefined}
        action={
          <FormControlLabel
            control={
              <Switch
                checked={unreadOnly}
                onChange={(e) => {
                  setUnreadOnly(e.target.checked);
                  setPage(1);
                }}
              />
            }
            label="Только непрочитанные"
          />
        }
      />

      {(query.isError || markRead.isError) && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {query.isError ? 'Не удалось загрузить отзывы. Попробуйте ещё раз.' : 'Не удалось отметить отзыв прочитанным.'}
        </Alert>
      )}

      {query.isPending ? (
        <Stack spacing={1.5}>
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} variant="rounded" height={120} />
          ))}
        </Stack>
      ) : items.length === 0 ? (
        <EmptyState
          compact
          icon={<FeedbackIcon />}
          title={unreadOnly ? 'Все отзывы прочитаны' : 'Отзывов пока нет'}
          description="Пользователи отправляют их из меню профиля."
        />
      ) : (
        <Stack spacing={1.5}>
          {items.map((item) => (
            <FeedbackCard
              key={item.id}
              item={item}
              onRead={(id) => markRead.mutate(id)}
              marking={markRead.isPending && markRead.variables === item.id}
              onOpenUser={onOpenUser}
            />
          ))}
        </Stack>
      )}

      {total > pageSize && (
        <TablePagination
          component="div"
          count={total}
          page={page - 1}
          onPageChange={(_, p) => setPage(p + 1)}
          rowsPerPage={pageSize}
          rowsPerPageOptions={ADMIN_PAGE_SIZES}
          onRowsPerPageChange={(e) => {
            setPageSize(Number(e.target.value));
            setPage(1);
          }}
          labelRowsPerPage="На странице:"
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} из ${count}`}
        />
      )}
    </Box>
  );
};
