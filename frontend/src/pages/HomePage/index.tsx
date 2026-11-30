import { useEffect, useState } from 'react';
import { Box, Container } from '@mui/material';
import { useAuth } from '../../context/AuthContext';
import { questionService } from '../../services/questionService';
import { categoryService } from '../../services/categoryService';
import { companyService } from '../../services/companyService';
import type { Category, Company, Question } from '../../types';
import { HeroSection } from './HeroSection';
import type { HomeStats } from './HeroSection';
import { HowItWorksSection } from './HowItWorksSection';
import { CategoriesSection } from './CategoriesSection';
import { CompaniesSection } from './CompaniesSection';
import { CtaSection } from './CtaSection';

export const HomePage = () => {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [stats, setStats] = useState<HomeStats>({ questions: 0, categories: 0, companies: 0 });
  const [categories, setCategories] = useState<Category[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [previewQuestion, setPreviewQuestion] = useState<Question | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;

    (async () => {
      // Запросы независимы: сбой одного (например, компаний у гостя) не должен ломать страницу.
      const [questionsRes, categoriesRes, companiesRes] = await Promise.allSettled([
        questionService.getQuestions(1, 1, true, undefined, undefined, undefined, undefined, true),
        categoryService.getCategories(1, 10, false),
        companyService.getCompaniesWithQuestions(1, 6, false, ''),
      ]);
      if (cancelled) return;

      const nextStats: HomeStats = { questions: 0, categories: 0, companies: 0 };
      let failed = false;

      if (questionsRes.status === 'fulfilled') {
        nextStats.questions = questionsRes.value.total;
        setPreviewQuestion(questionsRes.value.items[0] ?? null);
      } else {
        failed = true;
        console.error('Failed to load questions stats:', questionsRes.reason);
      }

      if (categoriesRes.status === 'fulfilled') {
        const { items, total } = categoriesRes.value;
        const active = items.filter((cat) => cat.is_active);
        nextStats.categories = total - (items.length - active.length);
        setCategories([...active].sort((a, b) => b.question_count - a.question_count).slice(0, 6));
      } else {
        failed = true;
        console.error('Failed to load categories:', categoriesRes.reason);
      }

      if (companiesRes.status === 'fulfilled') {
        nextStats.companies = companiesRes.value.total;
        setCompanies(companiesRes.value.items);
      } else {
        console.error('Failed to load companies:', companiesRes.reason);
      }

      setStats(nextStats);
      setHasError(failed);
      setIsLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, authLoading]);

  return (
    <Box sx={{ pb: { xs: 6, md: 10 } }}>
      <HeroSection isAuthenticated={isAuthenticated} stats={stats} preview={previewQuestion} />
      <Container maxWidth="lg">
        <HowItWorksSection />
        {/* Каталог категорий на бэкенде доступен только после входа, гостю блок не показываем. */}
        {(isAuthenticated || categories.length > 0) && (
          <CategoriesSection categories={categories} isLoading={isLoading} hasError={hasError} />
        )}
        <CompaniesSection companies={companies} />
        <CtaSection isAuthenticated={isAuthenticated} />
      </Container>
    </Box>
  );
};
