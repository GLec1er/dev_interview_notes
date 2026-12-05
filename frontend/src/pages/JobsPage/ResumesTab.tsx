import { useState, type DragEvent } from 'react';
import { Alert, Box, Button, Chip, Skeleton, Stack, TextField, Typography } from '@mui/material';
import { Add, DescriptionOutlined, UploadFileOutlined } from '@mui/icons-material';
import { ConfirmDialog, EmptyState } from '../../components/ui';
import { radius, useTokens } from '../../theme/tokens';
import { useDeleteResume, useImportResume, useResumes, useSaveResume } from '../../queries/jobs';
import type { Resume } from '../../types/jobs';
import { errorText } from '../BillingPage/format';
import { fullDate } from './format';

const MAX = 60_000;
const PDF_MAX = 5 * 1024 * 1024;

/** Загрузка PDF или текста и редактор версии; используется и в первом шаге подбора. */
export const ResumeEditor = ({ resume, onSaved, onCancel }: { resume?: Resume; onSaved: (r: Resume) => void; onCancel?: () => void }) => {
  const save = useSaveResume();
  const pdf = useImportResume();
  const [title, setTitle] = useState(resume?.title ?? '');
  const [text, setText] = useState(resume?.text ?? '');
  const [fileError, setFileError] = useState('');

  const { c } = useTokens();
  const [over, setOver] = useState(false);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError('');
    if (/\.pdf$/i.test(file.name)) {
      if (file.size > PDF_MAX) {
        setFileError('PDF больше 5 МБ');
        return;
      }
      // Текст достаёт сервер; сохраняется только после проверки и «Сохранить»
      pdf.mutate(file, {
        onSuccess: (r) => {
          setText(r.text);
          if (!title.trim()) setTitle(r.title);
        },
        onError: (err) => setFileError(errorText(err, 'Не удалось прочитать PDF')),
      });
      return;
    }
    if (!/\.(txt|md|markdown)$/i.test(file.name)) {
      setFileError('Поддерживаются PDF, .txt и .md. Из DOCX скопируйте текст и вставьте его в поле.');
      return;
    }
    const content = (await file.text()).slice(0, MAX);
    setText(content);
    if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ''));
  };

  const dirty = !resume || title !== resume.title || text !== resume.text;
  const valid = !!title.trim() && !!text.trim();

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void readFile(e.dataTransfer.files?.[0]);
  };

  return (
    <Stack spacing={1.5}>
      <Box
        component="label"
        onDragOver={(e: DragEvent) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          p: 2.5,
          cursor: pdf.isPending ? 'progress' : 'pointer',
          border: `1.5px dashed ${over ? c.accent : c.borderStrong}`,
          borderRadius: `${radius.md}px`,
          backgroundColor: over ? c.accentSoft : c.surface2,
          transition: 'background-color .15s, border-color .15s',
          '&:hover': { borderColor: c.accent },
          '&:focus-within': { borderColor: c.accent },
        }}
      >
        <UploadFileOutlined sx={{ fontSize: 36, color: c.accent }} />
        <Box>
          <Typography variant="subtitle2">{pdf.isPending ? 'Читаем PDF…' : 'Перетащите резюме в PDF сюда или нажмите, чтобы выбрать файл'}</Typography>
          <Typography variant="body2" color="text.secondary">
            PDF до 5 МБ и 10 страниц, также .txt и .md. Текст появится в поле ниже — проверьте его и сохраните.
          </Typography>
        </Box>
        <input
          type="file"
          hidden
          disabled={pdf.isPending}
          accept=".pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void readFile(file);
          }}
        />
      </Box>
      <TextField size="small" label="Название версии" placeholder="Например, Python Backend · EN" value={title} onChange={(e) => setTitle(e.target.value)} slotProps={{ htmlInput: { maxLength: 120 } }} />
      <TextField
        multiline
        minRows={10}
        maxRows={24}
        label="Текст резюме"
        value={text}
        onChange={(e) => setText(e.target.value)}
        slotProps={{ htmlInput: { maxLength: MAX } }}
        helperText={`${text.length.toLocaleString('ru-RU')} / ${MAX.toLocaleString('ru-RU')} символов. Хранится только текст.`}
      />
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
        <Button
          variant="contained"
          disabled={!valid || !dirty || save.isPending}
          onClick={() => save.mutate({ id: resume?.id, data: { title: title.trim(), text: text.trim() } }, { onSuccess: onSaved })}
        >
          Сохранить
        </Button>
        {onCancel && <Button onClick={onCancel}>Отмена</Button>}
      </Stack>
      {fileError && <Alert severity="info">{fileError}</Alert>}
      {pdf.isSuccess && !fileError && <Alert severity="success">Текст из PDF ({pdf.data.pages} стр.) вставлен в поле — проверьте его и сохраните.</Alert>}
      {save.isError && <Alert severity="error">{errorText(save.error, 'Не удалось сохранить резюме')}</Alert>}
    </Stack>
  );
};

export const ResumesTab = () => {
  const { c } = useTokens();
  const list = useResumes();
  const save = useSaveResume();
  const remove = useDeleteResume();
  const [selected, setSelected] = useState<string | 'new' | null>(null);
  const [confirm, setConfirm] = useState<Resume | null>(null);

  if (list.isPending) return <Skeleton variant="rounded" height={240} />;
  if (list.isError) return <Alert severity="error">Не удалось загрузить резюме.</Alert>;
  const resumes = list.data;
  const current = selected === 'new' ? undefined : (resumes.find((r) => r.id === selected) ?? resumes[0]);
  const creating = selected === 'new' || resumes.length === 0;

  return (
    <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', md: '280px 1fr' }, alignItems: 'start' }}>
      <Stack spacing={1.25}>
        {resumes.map((r) => {
          const active = !creating && current?.id === r.id;
          return (
            <Box
              key={r.id}
              component="button"
              type="button"
              onClick={() => setSelected(r.id)}
              aria-pressed={active}
              sx={{
                textAlign: 'left',
                p: 1.5,
                cursor: 'pointer',
                font: 'inherit',
                color: 'inherit',
                border: `1px solid ${active ? c.accent : c.border}`,
                borderRadius: `${radius.md}px`,
                backgroundColor: c.surface,
              }}
            >
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {r.title}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {r.is_primary ? 'Основное · ' : ''}
                {fullDate(r.updated_at)} · навыков: {r.skills.length}
              </Typography>
            </Box>
          );
        })}
        {resumes.length > 0 && (
          <Button startIcon={<Add />} onClick={() => setSelected('new')} sx={{ alignSelf: 'flex-start' }}>
            Новая версия
          </Button>
        )}
        <Typography variant="caption" color="text.secondary">
          Основная версия используется для процента совпадения в ленте и при подборе очереди. В карточке вакансии видно совпадение с каждой версией.
        </Typography>
      </Stack>

      <Box>
        {creating ? (
          <>
            {resumes.length === 0 && (
              <EmptyState compact icon={<DescriptionOutlined />} title="Резюме ещё нет" description="Вставьте текст резюме — по нему считается совпадение навыков с вакансиями." />
            )}
            <ResumeEditor onSaved={(r) => setSelected(r.id)} onCancel={resumes.length ? () => setSelected(null) : undefined} />
          </>
        ) : (
          current && (
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
                {current.skills.length ? (
                  current.skills.map((s) => <Chip key={s} size="small" label={s} />)
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    Навыки из словаря не найдены.
                  </Typography>
                )}
              </Stack>
              {/* key сбрасывает черновик при выборе другой версии или после сохранения */}
              <ResumeEditor key={`${current.id}:${current.updated_at}`} resume={current} onSaved={() => undefined} />
              <Stack direction="row" spacing={1}>
                {!current.is_primary && (
                  <Button variant="outlined" disabled={save.isPending} onClick={() => save.mutate({ id: current.id, data: { is_primary: true } })}>
                    Сделать основной
                  </Button>
                )}
                <Button color="error" onClick={() => setConfirm(current)}>
                  Удалить версию
                </Button>
              </Stack>
            </Stack>
          )
        )}
      </Box>
      <ConfirmDialog
        open={!!confirm}
        title="Удалить версию резюме?"
        description={confirm ? `«${confirm.title}» удалится без возможности восстановления.` : ''}
        confirmText="Удалить"
        loading={remove.isPending}
        onConfirm={() =>
          confirm &&
          remove.mutate(confirm.id, {
            onSettled: () => {
              setConfirm(null);
              setSelected(null);
            },
          })
        }
        onClose={() => setConfirm(null)}
      />
    </Box>
  );
};
