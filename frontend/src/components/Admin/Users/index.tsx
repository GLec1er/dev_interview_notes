import React, { Suspense, lazy, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  Link,
  MenuItem,
  Select,
  IconButton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  DeleteOutline as DeleteIcon,
  EditOutlined as EditIcon,
  InsightsOutlined as DetailsIcon,
  LockClockOutlined as LockedIcon,
  People as PeopleIcon,
  VerifiedUserOutlined as MfaIcon,
} from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { useAuth } from '../../../context/auth-context';
import {
  ADMIN_PAGE_SIZES,
  type AdminUserSort,
  type AdminUserStatus,
  useAdminUsers,
  useDebouncedValue,
  useDeleteUser,
  useToggleUserActive,
  useUpdateUser,
} from '../../../queries/admin';
import type { AdminUser, UserUpdate } from '../../../types';
import { useTokens } from '../../../theme/tokens';
import { plural } from '../../../utils/difficulty';
import { ConfirmDialog, EmptyState, SearchInput, getInitials } from '../../ui';
import { SectionHeader, StatusChip } from '../common';
import { UserDialog, type UserFormData } from './UserDialog';
import { relativeTime } from '../relativeTime';
import { avatarSrc } from '../../../utils/avatar';

// Карточка — отдельный чанк: открывается по клику, а чанк админки ограничен size-limit
const UserDetailsDrawer = lazy(() => import('./UserDetailsDrawer').then((m) => ({ default: m.UserDetailsDrawer })));

const COLUMNS = 6;

const STATUS_FILTERS: { value: AdminUserStatus | ''; label: string }[] = [
  { value: '', label: 'Все' },
  { value: 'active', label: 'Активные' },
  { value: 'blocked', label: 'Заблокированные' },
  { value: 'locked', label: 'Залочены после неудачных входов' },
  { value: 'admins', label: 'Админы' },
  { value: 'no_mfa_admins', label: 'Админы без 2FA' },
];

const SORTS: { value: string; label: string; sortBy: AdminUserSort; sortDir: 'asc' | 'desc' }[] = [
  { value: 'new', label: 'Сначала новые', sortBy: 'created_at', sortDir: 'desc' },
  { value: 'old', label: 'Сначала старые', sortBy: 'created_at', sortDir: 'asc' },
  { value: 'seen', label: 'Недавно активные', sortBy: 'last_seen_at', sortDir: 'desc' },
  { value: 'login', label: 'Недавно входили', sortBy: 'last_login', sortDir: 'desc' },
  { value: 'email', label: 'По email', sortBy: 'email', sortDir: 'asc' },
];

const isLocked = (u: AdminUser) => Boolean(u.locked_until && new Date(u.locked_until).getTime() > Date.now());

type AdminUserUpdate = UserUpdate & {
  email: string;
  is_active: boolean;
  is_admin: boolean;
  role: 'user' | 'admin';
  email_verified: boolean;
  last_login?: string | null;
};

const EMPTY_FORM: UserFormData = {
  first_name: '',
  last_name: '',
  email: '',
  avatar_url: '',
  is_active: true,
  is_admin: false,
  last_login: '',
  role: 'user',
  email_verified: false,
};

const apiError = (err: unknown, fallback: string) => {
  const detail = isAxiosError(err) ? err.response?.data?.detail : undefined;
  return typeof detail === 'string' ? detail : fallback;
};

const formatDateTimeForInput = (dateString?: string | null) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  // datetime-local ожидает локальное время YYYY-MM-DDTHH:mm, toISOString дал бы UTC.
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const parseDateTimeFromInput = (value: string): string | null => {
  if (!value) return null;
  return new Date(value).toISOString();
};

const formatDate = (dateString?: string | null) => {
  if (!dateString) return 'Никогда';
  return new Date(dateString).toLocaleString('ru-RU', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const AdminUsers: React.FC = () => {
  const { c } = useTokens();
  const [openDialog, setOpenDialog] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [formData, setFormData] = useState<UserFormData>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const { user: currentUser } = useAuth();
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(ADMIN_PAGE_SIZES[0]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState<AdminUserStatus | ''>('');
  const [sortKey, setSortKey] = useState('new');
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const sort = SORTS.find((x) => x.value === sortKey) ?? SORTS[0];
  // Смена запроса или фильтра сбрасывает страницу сразу, без лишнего запроса со старым page.
  const pageKey = `${debouncedSearch}|${statusFilter}|${sortKey}`;
  const [searchForPage, setSearchForPage] = useState(pageKey);
  if (searchForPage !== pageKey) {
    setSearchForPage(pageKey);
    setPage(1);
  }

  const usersQuery = useAdminUsers({
    page,
    limit: pageSize,
    q: debouncedSearch,
    status: statusFilter,
    sortBy: sort.sortBy,
    sortDir: sort.sortDir,
  });
  const updateUser = useUpdateUser();
  const toggleActive = useToggleUserActive();
  const removeUser = useDeleteUser();
  const users = (usersQuery.data?.items ?? []) as AdminUser[];
  const total = usersQuery.data?.total ?? 0;
  const isLoading = usersQuery.isPending;
  const loadError = usersQuery.isError ? 'Не удалось загрузить пользователей. Попробуйте ещё раз.' : null;
  const saving = updateUser.isPending;
  const deleting = removeUser.isPending;
  const updatingIds = new Set<string>(
    toggleActive.isPending && toggleActive.variables ? [toggleActive.variables.id] : [],
  );

  const handleOpenDialog = (user?: AdminUser) => {
    if (user) {
      setEditingUser(user);
      setFormData({
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        avatar_url: user.avatar_url || '',
        is_active: user.is_active,
        is_admin: user.is_admin,
        last_login: formatDateTimeForInput(user.last_login),
        role: user.role,
        email_verified: user.email_verified,
      });
    } else {
      setEditingUser(null);
      setFormData(EMPTY_FORM);
    }
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingUser(null);
    setError(null);
  };

  const handleSave = async () => {
    try {
      setError(null);

      if (!formData.first_name.trim()) {
        setError('Укажите имя');
        return;
      }
      if (!formData.last_name.trim()) {
        setError('Укажите фамилию');
        return;
      }
      if (!formData.email.trim()) {
        setError('Укажите email');
        return;
      }

      const updateData: AdminUserUpdate = {
        first_name: formData.first_name,
        last_name: formData.last_name,
        email: formData.email,
        avatar_url: formData.avatar_url || undefined,
        is_active: formData.is_active,
        is_admin: formData.is_admin,
        role: formData.role,
        email_verified: formData.email_verified,
      };

      if (formData.last_login) {
        updateData.last_login = parseDateTimeFromInput(formData.last_login);
      }

      if (editingUser) {
        await updateUser.mutateAsync({ id: editingUser.id, data: updateData });
      }

      handleCloseDialog();
    } catch (err) {
      setError(apiError(err, 'Не удалось сохранить пользователя'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      setError(null);
      await removeUser.mutateAsync(deleteTarget.id);
    } catch (err) {
      setError(apiError(err, 'Не удалось удалить пользователя'));
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleToggleActive = async (user: AdminUser) => {
    try {
      setError(null);
      await toggleActive.mutateAsync({ id: user.id, isActive: !user.is_active });
    } catch (err) {
      setError(apiError(err, 'Не удалось изменить статус пользователя'));
    }
  };

  const renderBody = () => {
    if (isLoading) {
      return (
        <TableRow>
          <TableCell colSpan={COLUMNS} align="center" sx={{ py: 6 }}>
            <CircularProgress size={24} />
          </TableCell>
        </TableRow>
      );
    }
    if (users.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={COLUMNS} sx={{ p: 2 }}>
            <EmptyState
              compact
              icon={<PeopleIcon />}
              title={debouncedSearch ? 'Ничего не найдено' : 'Пользователей пока нет'}
              description={debouncedSearch ? 'Попробуйте изменить запрос.' : undefined}
            />
          </TableCell>
        </TableRow>
      );
    }
    return users.map((user) => {
      const isSelf = user.id === currentUser?.id;
      return (
      <TableRow key={user.id} hover>
        <TableCell sx={{ minWidth: 260 }}>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
            <Avatar
              src={avatarSrc(user.avatar_url)}
              alt=""
              sx={{ width: 32, height: 32, backgroundColor: c.accentSoft, color: c.accent }}
            >
              {getInitials(user.first_name, user.last_name, user.email)}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Link
                component="button"
                type="button"
                variant="body2"
                underline="hover"
                onClick={() => setDetailsId(user.id)}
                sx={{ fontWeight: 500, color: 'text.primary', textAlign: 'left', display: 'block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {user.first_name} {user.last_name}
              </Link>
              <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                {user.email}
              </Typography>
            </Box>
          </Stack>
        </TableCell>
        <TableCell>
          <StatusChip active={user.email_verified} activeLabel="Подтверждён" inactiveLabel="Не подтверждён" />
        </TableCell>
        <TableCell>
          <Tooltip
            title={`Последний вход: ${formatDate(user.last_login)}${user.last_seen_ip ? ` · IP ${user.last_seen_ip}` : ''}`}
          >
            <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
              {relativeTime(user.last_seen_at ?? user.last_login)}
            </Typography>
          </Tooltip>
        </TableCell>
        <TableCell>
          <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
            <StatusChip active={user.role === 'admin'} activeLabel="Администратор" inactiveLabel="Пользователь" />
            {user.mfa_enabled && (
              <Tooltip title="Включена двухфакторная защита">
                <Chip size="small" icon={<MfaIcon />} label="2FA" color="success" variant="outlined" />
              </Tooltip>
            )}
            {user.role === 'admin' && !user.mfa_enabled && (
              <Tooltip title="Администратор без 2FA">
                <Chip size="small" label="без 2FA" color="warning" variant="outlined" />
              </Tooltip>
            )}
            {isLocked(user) && (
              <Tooltip title={`Залочен после неудачных входов до ${formatDate(user.locked_until)}`}>
                <Chip size="small" icon={<LockedIcon />} label="Залочен" color="error" variant="outlined" />
              </Tooltip>
            )}
          </Stack>
        </TableCell>
        <TableCell>
          <Stack direction="row" spacing={1} alignItems="center">
            {isSelf ? null : (
            <Tooltip title={user.is_active ? 'Заблокировать' : 'Разблокировать'}>
              <Box sx={{ display: 'inline-flex', alignItems: 'center', minWidth: 58, justifyContent: 'center' }}>
                {updatingIds.has(user.id) ? (
                  <CircularProgress size={20} />
                ) : (
                  <Switch
                    checked={user.is_active}
                    onChange={() => handleToggleActive(user)}
                    slotProps={{ input: { 'aria-label': `Статус пользователя ${user.email}` } }}
                  />
                )}
              </Box>
            </Tooltip>
            )}
            <StatusChip active={user.is_active} activeLabel="Активен" inactiveLabel="Заблокирован" />
          </Stack>
        </TableCell>
        <TableCell align="right">
          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
            <Tooltip title="Карточка: активность, сессии, безопасность">
              <IconButton onClick={() => setDetailsId(user.id)} aria-label="Подробнее">
                <DetailsIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Редактировать">
              <IconButton onClick={() => handleOpenDialog(user)} aria-label="Редактировать">
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            {!isSelf && (
              <Tooltip title="Удалить">
                <IconButton
                  onClick={() => setDeleteTarget(user)}
                  aria-label="Удалить"
                  sx={{ '&:hover': { color: 'error.main' } }}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </TableCell>
      </TableRow>
      );
    });
  };

  return (
    <Box>
      <SectionHeader
        title="Пользователи"
        count={isLoading ? undefined : `${total} ${plural(total, ['пользователь', 'пользователя', 'пользователей'])}`}
      />

      {(error || loadError) && !openDialog && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error ?? loadError}
        </Alert>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 1.5 }}>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Поиск по имени или email"
          maxLength={200}
          sx={{ flex: 1 }}
        />
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel id="users-sort">Сортировка</InputLabel>
          <Select labelId="users-sort" label="Сортировка" value={sortKey} onChange={(e) => setSortKey(e.target.value)}>
            {SORTS.map((x) => (
              <MenuItem key={x.value} value={x.value}>
                {x.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap', rowGap: 1 }} role="group" aria-label="Быстрые фильтры">
        {STATUS_FILTERS.map((f) => (
          <Chip
            key={f.value || 'all'}
            label={f.label}
            size="small"
            clickable
            color={statusFilter === f.value ? 'primary' : 'default'}
            variant={statusFilter === f.value ? 'filled' : 'outlined'}
            onClick={() => setStatusFilter(f.value)}
            aria-pressed={statusFilter === f.value}
          />
        ))}
      </Stack>

      <TableContainer>
        <Table size="small" sx={{ minWidth: 920 }}>
          <TableHead>
            <TableRow>
              <TableCell>Пользователь</TableCell>
              <TableCell>Email</TableCell>
              <TableCell>Активность</TableCell>
              <TableCell>Роль и защита</TableCell>
              <TableCell>Статус</TableCell>
              <TableCell align="right">Действия</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>{renderBody()}</TableBody>
        </Table>
        {total > 0 && (
          <TablePagination
            component="div"
            count={total}
            page={page - 1}
            onPageChange={(_, newPage) => setPage(newPage + 1)}
            rowsPerPage={pageSize}
            onRowsPerPageChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            rowsPerPageOptions={ADMIN_PAGE_SIZES}
            labelRowsPerPage="Строк на странице"
            labelDisplayedRows={({ from, to, count }) => `${from}–${to} из ${count}`}
            getItemAriaLabel={(type) => (type === 'previous' ? 'Предыдущая страница' : 'Следующая страница')}
          />
        )}
      </TableContainer>

      <UserDialog
        open={openDialog}
        isSelf={editingUser?.id === currentUser?.id}
        meta={
          editingUser
            ? {
                id: editingUser.id,
                created: formatDate(editingUser.created_at),
                updated: editingUser.updated_at ? formatDate(editingUser.updated_at) : undefined,
              }
            : null
        }
        formData={formData}
        setFormData={setFormData}
        error={error}
        onClearError={() => setError(null)}
        saving={saving}
        onSave={handleSave}
        onClose={handleCloseDialog}
      />

      {detailsId && (
        <Suspense fallback={null}>
          <UserDetailsDrawer userId={detailsId} onClose={() => setDetailsId(null)} />
        </Suspense>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить пользователя?"
        description={
          deleteTarget
            ? `Пользователь ${deleteTarget.email} будет удалён. Это действие нельзя отменить.`
            : undefined
        }
        confirmText="Удалить"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
};
