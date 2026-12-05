import { Navigate, createBrowserRouter } from 'react-router-dom';
import type { RouteObject } from 'react-router-dom';
import { PageSpinner, RootLayout } from './components/layout/RootLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { GuestRoute } from './components/GuestRoute';
import { RouteError } from './components/RouteError';
import { AppLayout } from './components/layout/AppLayout';
import { AuthLayout } from './components/layout/AuthLayout';
import { NotFoundPage } from './pages/NotFoundPage';

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <RootLayout />,
    errorElement: <RouteError fullPage />,
    HydrateFallback: PageSpinner,
    children: [
      {
        element: <GuestRoute />,
        children: [
          {
            element: <AuthLayout />,
            children: [
              {
                errorElement: <RouteError />,
                children: [
                  { path: 'login', lazy: () => import('./pages/LoginPage').then((m) => ({ Component: m.LoginPage })) },
                  { path: 'register', lazy: () => import('./pages/RegisterPage').then((m) => ({ Component: m.RegisterPage })) },
                  {
                    path: 'forgot-password',
                    lazy: () => import('./pages/ForgotPasswordPage').then((m) => ({ Component: m.ForgotPasswordPage })),
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        element: <AuthLayout />,
        children: [
          {
            errorElement: <RouteError />,
            children: [
              {
                path: 'reset-password',
                lazy: () => import('./pages/ResetPasswordPage').then((m) => ({ Component: m.ResetPasswordPage })),
              },
            ],
          },
        ],
      },
      {
        element: <AppLayout />,
        children: [
          {
            errorElement: <RouteError />,
            children: [
              { index: true, lazy: () => import('./pages/HomePage').then((m) => ({ Component: m.HomePage })) },
              // System Design симулятор открыт и гостям: их прогресс живёт в localStorage
              { path: 'system-design', lazy: () => import('./pages/SystemDesignPage').then((m) => ({ Component: m.SystemDesignPage })) },
              {
                path: 'system-design/:chapter',
                lazy: () => import('./pages/SystemDesignPage/ChapterPage').then((m) => ({ Component: m.SystemDesignChapterPage })),
              },
              {
                element: <ProtectedRoute />,
                children: [
                  { path: 'companies', lazy: () => import('./pages/CompaniesPage').then((m) => ({ Component: m.CompaniesPage })) },
                  {
                    path: 'companies/:companyId/questions',
                    lazy: () => import('./pages/CompanyQuestionsPage').then((m) => ({ Component: m.CompanyQuestionsPage })),
                  },
                  {
                    path: 'companies/:companyId/interview/:questionIndex',
                    lazy: () => import('./pages/InterviewModePage').then((m) => ({ Component: m.InterviewModePage })),
                  },
                  {
                    path: 'companies/:companyId/mock/:mockId/:questionIndex',
                    lazy: () => import('./pages/MockInterviewPage').then((m) => ({ Component: m.MockInterviewPage })),
                  },
                  { path: 'questions', lazy: () => import('./pages/QuestionsPage').then((m) => ({ Component: m.QuestionsPage })) },
                  {
                    path: 'questions/:questionId',
                    lazy: () => import('./pages/QuestionDetailPage').then((m) => ({ Component: m.QuestionDetailPage })),
                  },
                  { path: 'profile', lazy: () => import('./pages/UserProfilePage').then((m) => ({ Component: m.UserProfilePage })) },
                  // Вкладки раздела маршрутизируются внутри его чанка — не раздуваем стартовый бандл
                  { path: 'jobs/*', lazy: () => import('./pages/JobsPage').then((m) => ({ Component: m.JobsLayout })) },
                  { path: 'billing', lazy: () => import('./pages/BillingPage').then((m) => ({ Component: m.BillingPage })) },
                  {
                    path: 'billing/mock-checkout/:paymentId',
                    lazy: () => import('./pages/BillingPage/MockCheckoutPage').then((m) => ({ Component: m.MockCheckoutPage })),
                  },
                  { path: 'favorites', lazy: () => import('./pages/FavoritesPage').then((m) => ({ Component: m.FavoritesPage })) },
                  { path: 'roadmap', lazy: () => import('./pages/RoadmapsPage').then((m) => ({ Component: m.RoadmapsPage })) },
                  {
                    path: 'roadmap/:slug',
                    lazy: () => import('./pages/RoadmapsPage/RoadmapPage').then((m) => ({ Component: m.RoadmapPage })),
                  },
                  {
                    path: 'roadmap/:slug/step/:stepId/interview/:questionIndex',
                    lazy: () => import('./pages/RoadmapsPage/RoadmapInterviewPage').then((m) => ({ Component: m.RoadmapInterviewPage })),
                  },
                ],
              },
              {
                element: <ProtectedRoute requiredRole="admin" />,
                children: [
                  { path: 'admin', element: <Navigate to="overview" replace /> },
                  { path: 'admin/:section', lazy: () => import('./pages/AdminPage').then((m) => ({ Component: m.AdminPage })) },
                ],
              },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
