import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  CircularProgress,
  IconButton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import { DeleteOutline as DeleteIcon, EditOutlined as EditIcon, People as PeopleIcon } from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { useAuth } from '../../../context/auth-context';
import { userService } from '../../../services/userService';
import type { User, UserUpdate } from '../../../types';
import { useTokens } from '../../../theme/tokens';
import { plural } from '../../../utils/difficulty';
import { ConfirmDialog, EmptyState, getInitials } from '../../ui';
import { SectionHeader, StatusChip } from '../common';
import { UserDialog, type UserFormData } from './UserDialog';

const ITEMS_PER_PAGE = 100000;
const COLUMNS = 6;

/** API отдаёт служебные даты, которых нет в общем типе User. */
type AdminUser = User & { created_at?: string; updated_at?: string };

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
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [formData, setFormData] = useState<UserFormData>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const { user: currentUser } = useAuth();
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsers = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await userService.getUsers(1, ITEMS_PER_PAGE, 'created_at', 'desc');
      setUsers(data.items);
      setError(null);
    } catch (err) {
      console.error('Failed to load users:', err);
      setError('Не удалось загрузить пользователей. Попробуйте ещё раз.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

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

      setSaving(true);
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
        await userService.updateUser(editingUser.id, updateData);
      }

      handleCloseDialog();
      loadUsers();
    } catch (err) {
      setError(apiError(err, 'Не удалось сохранить пользователя'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      setError(null);
      await userService.deleteUser(deleteTarget.id);
      loadUsers();
    } catch (err) {
      setError(apiError(err, 'Не удалось удалить пользователя'));
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleToggleActive = async (user: AdminUser) => {
    try {
      setUpdatingIds((prev) => new Set(prev).add(user.id));
      setError(null);

      await userService.toggleUserActive(user.id, !user.is_active);

      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, is_active: !u.is_active } : u)));
    } catch (err) {
      setError(apiError(err, 'Не удалось изменить статус пользователя'));
    } finally {
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        next.delete(user.id);
        return next;
      });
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
            <EmptyState compact icon={<PeopleIcon />} title="Пользователей пока нет" />
          </TableCell>
        </TableRow>
      );
    }
    return users.map((user) => (
      <TableRow key={user.id} hover>
        <TableCell>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
            <Avatar
              src={user.avatar_url}
              alt=""
              sx={{ width: 32, height: 32, backgroundColor: c.accentSoft, color: c.accent }}
            >
              {getInitials(user.first_name, user.last_name, user.email)}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>
                {user.first_name} {user.last_name}
              </Typography>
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
          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
            {formatDate(user.last_login)}
          </Typography>
        </TableCell>
        <TableCell>
          <StatusChip active={user.role === 'admin'} activeLabel="Администратор" inactiveLabel="Пользователь" />
        </TableCell>
        <TableCell>
          <Stack direction="row" spacing={1} alignItems="center">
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
            <StatusChip active={user.is_active} activeLabel="Активен" inactiveLabel="Заблокирован" />
          </Stack>
        </TableCell>
        <TableCell align="right">
          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
            <Tooltip title="Редактировать">
              <IconButton onClick={() => handleOpenDialog(user)} aria-label="Редактировать">
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={user.id === currentUser?.id ? 'Нельзя удалить самого себя' : 'Удалить'}>
              <span>
                <IconButton
                  onClick={() => setDeleteTarget(user)}
                  aria-label="Удалить"
                  disabled={user.id === currentUser?.id}
                  sx={{ '&:hover': { color: 'error.main' } }}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        </TableCell>
      </TableRow>
    ));
  };

  return (
    <Box>
      <SectionHeader
        title="Пользователи"
        count={isLoading ? undefined : `${users.length} ${plural(users.length, ['пользователь', 'пользователя', 'пользователей'])}`}
      />

      {error && !openDialog && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <TableContainer>
        <Table size="small" sx={{ minWidth: 920 }}>
          <TableHead>
            <TableRow>
              <TableCell>Пользователь</TableCell>
              <TableCell>Email</TableCell>
              <TableCell>Последний вход</TableCell>
              <TableCell>Роль</TableCell>
              <TableCell>Статус</TableCell>
              <TableCell align="right">Действия</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>{renderBody()}</TableBody>
        </Table>
      </TableContainer>

      <UserDialog
        open={openDialog}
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
