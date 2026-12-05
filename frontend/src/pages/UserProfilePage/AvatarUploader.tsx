import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Avatar, Box, CircularProgress, IconButton, ListItemIcon, Menu, MenuItem, Tooltip } from '@mui/material';
import { DeleteOutline, PhotoCameraOutlined, UploadRounded } from '@mui/icons-material';
import type { User } from '../../types';
import { getInitials } from '../../components/ui';
import { useDeleteAvatar, useUploadAvatar } from '../../queries/study';
import { useTokens } from '../../theme/tokens';
import { avatarSrc, resizeAvatar } from '../../utils/avatar';

interface AvatarUploaderProps {
  user: User;
  size?: number;
  onError: (message: string) => void;
}

const errorText = (err: unknown) => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  return err instanceof Error ? err.message : 'Не удалось загрузить фото';
};

/** Аватар с кнопкой-камерой: фото ужимается в браузере до 320×320 и уходит на сервер. */
export const AvatarUploader = ({ user, size = 88, onError }: AvatarUploaderProps) => {
  const { c } = useTokens();
  const input = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [preparing, setPreparing] = useState(false);
  const upload = useUploadAvatar();
  const remove = useDeleteAvatar();
  const busy = preparing || upload.isPending || remove.isPending;
  const fullName = `${user.first_name} ${user.last_name}`.trim() || user.email;

  const pick = () => {
    setMenu(null);
    input.current?.click();
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPreparing(true);
    try {
      const blob = await resizeAvatar(file);
      setPreparing(false);
      await upload.mutateAsync(blob);
    } catch (err) {
      onError(errorText(err));
    } finally {
      setPreparing(false);
    }
  };

  const onRemove = async () => {
    setMenu(null);
    try {
      await remove.mutateAsync();
    } catch (err) {
      onError(errorText(err));
    }
  };

  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <Avatar
        src={avatarSrc(user.avatar_url)}
        alt={fullName}
        sx={{ width: size, height: size, fontSize: size / 3.2, fontWeight: 600, border: `1px solid ${c.border}`, bgcolor: c.surface2, color: c.textMuted }}
      >
        {getInitials(user.first_name, user.last_name, user.email)}
      </Avatar>
      {busy && (
        <Box sx={{ position: 'absolute', inset: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: 'rgba(0,0,0,0.45)' }}>
          <CircularProgress size={size / 3} sx={{ color: '#fff' }} aria-label="Загружаем фото" />
        </Box>
      )}
      <Tooltip title={user.avatar_url ? 'Сменить фото' : 'Загрузить фото'}>
        <IconButton
          size="small"
          disabled={busy}
          onClick={(e) => (user.avatar_url ? setMenu(e.currentTarget) : pick())}
          aria-label={user.avatar_url ? 'Сменить или удалить фото' : 'Загрузить фото'}
          aria-haspopup={user.avatar_url ? 'menu' : undefined}
          sx={{
            position: 'absolute',
            right: -2,
            bottom: -2,
            width: 32,
            height: 32,
            bgcolor: c.surface,
            border: `1px solid ${c.border}`,
            color: c.text,
            boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
            '&:hover': { bgcolor: c.surfaceHover },
          }}
        >
          <PhotoCameraOutlined sx={{ fontSize: 17 }} />
        </IconButton>
      </Tooltip>
      <input ref={input} type="file" accept="image/*" hidden onChange={onFile} data-testid="avatar-input" />
      <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
        <MenuItem onClick={pick}>
          <ListItemIcon>
            <UploadRounded fontSize="small" />
          </ListItemIcon>
          Загрузить новое
        </MenuItem>
        <MenuItem onClick={onRemove}>
          <ListItemIcon>
            <DeleteOutline fontSize="small" />
          </ListItemIcon>
          Удалить фото
        </MenuItem>
      </Menu>
    </Box>
  );
};
