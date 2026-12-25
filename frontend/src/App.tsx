import { Toast, I18nProvider } from '@heroui/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { intlLocale } from './i18n';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { ApiError } from './api/client';
import { LoginPage } from './features/auth/LoginPage';
import { AppShell } from './features/layout/AppShell';
import { ProjectsPage } from './features/projects/ProjectsPage';
import { ProjectPage } from './features/project/ProjectPage';
import { TimePage } from './features/time/TimePage';
import { ReportsPage } from './features/reports/ReportsPage';
import { NewReportPage } from './features/reports/NewReportPage';
import { ProfilePage } from './features/profile/ProfilePage';
import { ConsentPage } from './features/mcp/ConsentPage';
import { McpPage } from './features/mcp/McpPage';
import { NotFound } from './features/layout/NotFound';

// Task page pulls in the graph + editor bundles; load it on demand.
const TaskPage = lazy(() => import('./features/task/TaskPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
    },
  },
});

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to="/projects" replace /> },
      { path: 'projects', element: <ProjectsPage /> },
      { path: 'projects/:id', element: <ProjectPage /> },
      {
        path: 'tasks/:id',
        element: (
          <Suspense fallback={null}>
            <TaskPage />
          </Suspense>
        ),
      },
      { path: 'time', element: <TimePage /> },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'reports/new', element: <NewReportPage /> },
      { path: 'profile', element: <ProfilePage /> },
      { path: 'mcp', element: <McpPage /> },
      { path: 'oauth/authorize', element: <ConsentPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  return (
    <I18nProvider locale={intlLocale()}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toast.Provider placement="bottom end" />
      </QueryClientProvider>
    </I18nProvider>
  );
}
