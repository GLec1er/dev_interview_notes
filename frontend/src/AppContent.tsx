import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AppLayout } from './components/layout/AppLayout';
import { AuthLayout } from './components/layout/AuthLayout';

import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { QuestionsPage } from './pages/QuestionsPage';
import { QuestionDetailPage } from './pages/QuestionDetailPage';
import { AdminPage } from './pages/AdminPage';
import { UserProfilePage } from './pages/UserProfilePage';
import { FavoritesPage } from './pages/FavoritesPage';
import { RoadmapsPage } from './pages/RoadmapsPage';
import { CompaniesPage } from './pages/CompaniesPage';
import { CompanyQuestionsPage } from './pages/CompanyQuestionsPage';
import { InterviewModePage } from './pages/InterviewModePage';

const protect = (element: React.ReactNode, requiredRole?: 'admin') => (
  <ProtectedRoute requiredRole={requiredRole}>{element}</ProtectedRoute>
);

function AppContent() {
  return (
    <Router>
      <AuthProvider>
        <Routes>
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
          </Route>

          <Route element={<AppLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/companies" element={protect(<CompaniesPage />)} />
            <Route path="/companies/:companyId/questions" element={protect(<CompanyQuestionsPage />)} />
            <Route path="/companies/:companyId/interview/:questionIndex" element={protect(<InterviewModePage />)} />
            <Route path="/questions" element={protect(<QuestionsPage />)} />
            <Route path="/questions/:questionId" element={protect(<QuestionDetailPage />)} />
            <Route path="/admin" element={protect(<AdminPage />, 'admin')} />
            <Route path="/profile" element={protect(<UserProfilePage />)} />
            <Route path="/favorites" element={protect(<FavoritesPage />)} />
            <Route path="/roadmap" element={protect(<RoadmapsPage />)} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </Router>
  );
}

export default AppContent;
