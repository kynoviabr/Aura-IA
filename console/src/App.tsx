import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { errorStatus } from '@/lib/api';
import { Loader2, WifiOff } from 'lucide-react';
import { BrandButton } from '@/components/ui/brand-button';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import Layout from '@/components/Layout';
import LoginPage from '@/pages/LoginPage';
import NewPasswordPage from '@/pages/NewPasswordPage';

const OverviewPage = lazy(() => import('@/pages/OverviewPage'));
const WorkspacesPage = lazy(() => import('@/pages/WorkspacesPage'));
const WorkspaceDetailPage = lazy(() => import('@/pages/WorkspaceDetailPage'));
const AppsPage = lazy(() => import('@/pages/AppsPage'));
const ProvidersPage = lazy(() => import('@/pages/ProvidersPage'));
const CreditsPage = lazy(() => import('@/pages/CreditsPage'));
const EvalPage = lazy(() => import('@/pages/EvalPage'));
const AlertsPage = lazy(() => import('@/pages/AlertsPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));

// Repete uma vez só falhas de rede ou do servidor (5xx); 4xx (sem permissão, não existe) já é a resposta final.
const queryClient = new QueryClient({ defaultOptions: { queries: {
  staleTime: 30_000, refetchOnWindowFocus: true,
  retry: (count, e) => { const s = errorStatus(e); return count < 1 && (s === 0 || s >= 500); },
} } });

function Loading() {
  return <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground" aria-busy="true" aria-label="Carregando"><Loader2 className="h-5 w-5 animate-spin" /></div>;
}

function Offline() {
  const { offline, retry, signOut } = useAuth();
  return (
    <div className="min-h-screen gradient-hero flex items-center justify-center p-4">
      <div role="alert" className="w-full max-w-sm space-y-4 rounded-modal bg-card p-8 text-center shadow-stripe-xl">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[hsl(var(--warning-bg))] text-[hsl(var(--warning))]"><WifiOff className="h-5 w-5" aria-hidden="true" /></span>
        <h1 className="font-heading text-lg font-bold">Não conseguimos falar com o servidor da Aura.</h1>
        <p className="text-xs text-muted-foreground">{offline}</p>
        <BrandButton className="w-full" onClick={retry}>Tentar de novo</BrandButton>
        <button type="button" onClick={signOut} className="text-xs text-muted-foreground hover:underline">Sair</button>
      </div>
    </div>
  );
}

function Guard() {
  const { session, me, loading, offline } = useAuth();
  if (loading) return <Loading />;
  if (session && !me && offline) return <Offline />;
  if (!session || !me) return <LoginPage />;
  return <Layout />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route path="/nova-senha" element={<NewPasswordPage />} />
                <Route element={<Guard />}>
                  <Route index element={<OverviewPage />} />
                  <Route path="empresas" element={<WorkspacesPage />} />
                  <Route path="empresas/:id" element={<WorkspaceDetailPage />} />
                  <Route path="aplicacoes" element={<AppsPage />} />
                  <Route path="ia" element={<ProvidersPage />} />
                  <Route path="creditos" element={<CreditsPage />} />
                  <Route path="avaliacao" element={<EvalPage />} />
                  <Route path="alertas" element={<AlertsPage />} />
                  <Route path="configuracoes" element={<SettingsPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </Suspense>
          </BrowserRouter>
          <Toaster />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
