import type { QueryClient } from '@tanstack/react-query';
import { QueryClientProvider } from '@tanstack/react-query';
import { Navigate, Route, Routes } from 'react-router';
import { CurrentUserProvider, useCurrentUser } from './auth/current-user';
import { Layout } from './Layout';
import { DashboardPage } from './pages/DashboardPage';
import { InspectionsPage } from './pages/InspectionsPage';
import { InspectPage } from './pages/InspectPage';

function HomeRedirect() {
  const { user } = useCurrentUser();
  if (!user) return null;
  return <Navigate to={user.role === 'QUALITY_ENGINEER' ? '/inspect' : '/dashboard'} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomeRedirect />} />
        <Route path="inspect" element={<InspectPage />} />
        <Route path="inspections" element={<InspectionsPage />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App({ queryClient }: { queryClient: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <CurrentUserProvider>
        <AppRoutes />
      </CurrentUserProvider>
    </QueryClientProvider>
  );
}
