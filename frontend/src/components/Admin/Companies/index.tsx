import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Stack,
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
  Add as AddIcon,
  Business as BusinessIcon,
  DeleteOutline as DeleteIcon,
  EditOutlined as EditIcon,
  ListAlt as QuestionsIcon,
} from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { companyService } from '../../../services/companyService';
import type { Company, CompanyCreate, CompanyUpdate, Question } from '../../../types';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import { plural } from '../../../utils/difficulty';
import { ConfirmDialog, EmptyState, SearchInput } from '../../ui';
import { SectionHeader, StatusChip } from '../common';
import { CompanyDialog, type CompanyFormData } from './CompanyDialog';
import { CompanyQuestionsDialog } from './CompanyQuestionsDialog';

const ITEMS_PER_PAGE = 10;
const COLUMNS = 5;

const EMPTY_FORM: CompanyFormData = { name: '', slug: '', description: '', logo_url: '', is_active: true };

const apiError = (err: unknown, fallback: string) => {
  const detail = isAxiosError(err) ? err.response?.data?.detail : undefined;
  return typeof detail === 'string' ? detail : fallback;
};

const CompanyLogo = ({ src, name }: { src?: string; name: string }) => {
  const { c } = useTokens();
  return (
    <Box
      sx={{
        width: 28,
        height: 28,
        flexShrink: 0,
        borderRadius: `${radius.sm}px`,
        border: `1px solid ${c.border}`,
        backgroundColor: src ? '#fff' : c.surface2,
        display: 'grid',
        placeItems: 'center',
        overflow: 'hidden',
        color: c.textMuted,
        fontSize: '0.75rem',
        fontWeight: 600,
      }}
    >
      {src ? (
        <Box component="img" loading="lazy" decoding="async" src={src} alt="" sx={{ width: '100%', height: '100%', objectFit: 'contain', p: '3px' }} />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </Box>
  );
};

export const AdminCompanies: React.FC = () => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [formData, setFormData] = useState<CompanyFormData>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedCompanyQuestions, setSelectedCompanyQuestions] = useState<Question[]>([]);
  const [showQuestionsDialog, setShowQuestionsDialog] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Company | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCompanies = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await companyService.getCompaniesWithQuestions(page, ITEMS_PER_PAGE, false, '');
      setCompanies(data.items);
      setTotal(data.total);
      setError(null);
    } catch (err) {
      console.error('Failed to load companies:', err);
      setError('Не удалось загрузить компании. Попробуйте ещё раз.');
    } finally {
      setIsLoading(false);
    }
  }, [page]);

  const loadCompanyQuestions = useCallback(async (companyId: string) => {
    try {
      setQuestionsLoading(true);
      const data = await companyService.getCompanyQuestions(companyId);
      setSelectedCompanyQuestions(data.items);
    } catch (err) {
      console.error('Failed to load company questions:', err);
      setError('Не удалось загрузить вопросы компании.');
    } finally {
      setQuestionsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const visibleCompanies = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return companies;
    return companies.filter(
      (company) => company.name.toLowerCase().includes(query) || company.slug.toLowerCase().includes(query),
    );
  }, [companies, search]);

  const handleOpenDialog = (company?: Company) => {
    if (company) {
      setEditingCompany(company);
      setFormData({
        name: company.name,
        slug: company.slug,
        description: company.description || '',
        logo_url: company.logo_url || '',
        is_active: company.is_active,
      });
    } else {
      setEditingCompany(null);
      setFormData(EMPTY_FORM);
    }
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingCompany(null);
  };

  const handleFormChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSave = async () => {
    if (!formData.name || !formData.slug) {
      setError('Название и slug обязательны');
      return;
    }

    try {
      setSaving(true);
      setError(null);
      if (editingCompany) {
        const updateData: CompanyUpdate = {};
        if (formData.name !== editingCompany.name) updateData.name = formData.name;
        if (formData.slug !== editingCompany.slug) updateData.slug = formData.slug;
        if (formData.description !== editingCompany.description) updateData.description = formData.description;
        if (formData.logo_url !== editingCompany.logo_url) updateData.logo_url = formData.logo_url;
        if (formData.is_active !== editingCompany.is_active) updateData.is_active = formData.is_active;

        await companyService.updateCompany(editingCompany.id, updateData);
        setSuccess('Компания обновлена');
      } else {
        const createData: CompanyCreate = {
          name: formData.name,
          slug: formData.slug,
          description: formData.description || undefined,
          logo_url: formData.logo_url || undefined,
        };
        await companyService.createCompany(createData);
        setSuccess('Компания создана');
      }

      handleCloseDialog();
      loadCompanies();

      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(apiError(err, 'Не удалось сохранить компанию'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      setError(null);
      await companyService.deleteCompany(deleteTarget.id);
      setSuccess('Компания удалена');
      loadCompanies();
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(apiError(err, 'Не удалось удалить компанию'));
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleShowQuestions = (company: Company) => {
    setSelectedCompany(company);
    setShowQuestionsDialog(true);
    loadCompanyQuestions(company.id);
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
    if (visibleCompanies.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={COLUMNS} sx={{ p: 2 }}>
            <EmptyState
              compact
              icon={<BusinessIcon />}
              title={search ? 'Ничего не найдено' : 'Компаний пока нет'}
              description={search ? 'Попробуйте изменить запрос.' : 'Добавьте первую компанию.'}
            />
          </TableCell>
        </TableRow>
      );
    }
    return visibleCompanies.map((company) => (
      <TableRow key={company.id} hover>
        <TableCell>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <CompanyLogo src={company.logo_url} name={company.name} />
            <Typography variant="body2" sx={{ fontWeight: 500 }}>
              {company.name}
            </Typography>
          </Stack>
        </TableCell>
        <TableCell>
          <Typography variant="body2" color="text.secondary" sx={{ fontFamily: fonts.mono, fontSize: '0.8125rem' }}>
            {company.slug}
          </Typography>
        </TableCell>
        <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>{company.questions_count || 0}</TableCell>
        <TableCell>
          <StatusChip active={company.is_active} activeLabel="Активна" inactiveLabel="Неактивна" />
        </TableCell>
        <TableCell align="right">
          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
            <Tooltip title="Вопросы компании">
              <IconButton onClick={() => handleShowQuestions(company)} aria-label="Вопросы компании">
                <QuestionsIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Редактировать">
              <IconButton onClick={() => handleOpenDialog(company)} aria-label="Редактировать">
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Удалить">
              <IconButton onClick={() => setDeleteTarget(company)} aria-label="Удалить" sx={{ '&:hover': { color: 'error.main' } }}>
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </TableCell>
      </TableRow>
    ));
  };

  return (
    <Box sx={{ width: '100%' }}>
      <SectionHeader
        title="Компании"
        count={isLoading && total === 0 ? undefined : `${total} ${plural(total, ['компания', 'компании', 'компаний'])}`}
      />

      {error && !openDialog && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert severity="success" onClose={() => setSuccess(null)} sx={{ mb: 2 }}>
          {success}
        </Alert>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <SearchInput value={search} onChange={setSearch} placeholder="Поиск по названию или slug" sx={{ flex: 1 }} />
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => handleOpenDialog()} sx={{ flexShrink: 0 }}>
          Добавить компанию
        </Button>
      </Stack>

      <TableContainer>
        <Table size="small" sx={{ minWidth: 680 }}>
          <TableHead>
            <TableRow>
              <TableCell>Компания</TableCell>
              <TableCell>Slug</TableCell>
              <TableCell>Вопросов</TableCell>
              <TableCell>Статус</TableCell>
              <TableCell align="right">Действия</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>{renderBody()}</TableBody>
        </Table>
        {total > ITEMS_PER_PAGE && (
          <TablePagination
            component="div"
            count={total}
            page={page - 1}
            onPageChange={(_, newPage) => setPage(newPage + 1)}
            rowsPerPage={ITEMS_PER_PAGE}
            rowsPerPageOptions={[ITEMS_PER_PAGE]}
            labelRowsPerPage="Строк на странице"
            labelDisplayedRows={({ from, to, count }) => `${from}–${to} из ${count}`}
            getItemAriaLabel={(type) => (type === 'previous' ? 'Предыдущая страница' : 'Следующая страница')}
          />
        )}
      </TableContainer>

      <CompanyDialog
        open={openDialog}
        isEditing={Boolean(editingCompany)}
        formData={formData}
        setFormData={setFormData}
        onFieldChange={handleFormChange}
        error={error}
        onClearError={() => setError(null)}
        saving={saving}
        onSave={handleSave}
        onClose={handleCloseDialog}
      />

      <CompanyQuestionsDialog
        open={showQuestionsDialog}
        companyName={selectedCompany?.name}
        questions={selectedCompanyQuestions}
        loading={questionsLoading}
        onClose={() => setShowQuestionsDialog(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить компанию?"
        description={deleteTarget ? `Компания «${deleteTarget.name}» будет удалена без возможности восстановления.` : undefined}
        confirmText="Удалить"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
};
