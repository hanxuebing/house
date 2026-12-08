import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { BrowserRouter } from 'react-router';
import { Toaster } from '@/components/ui/toaster';
import { AppRoutes } from '@/router';
import { applyThemeToDom, useThemeStore } from '@/stores/theme-store';

const defaultQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: 0,
      refetchOnWindowFocus: false,
    },
  },
});

export function AppProviders({
  queryClient = defaultQueryClient,
  children,
}: {
  queryClient?: QueryClient;
  children: React.ReactNode;
}) {
  const mode = useThemeStore((s) => s.mode);

  useEffect(() => {
    applyThemeToDom(mode);
  }, [mode]);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}

export function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProviders>
  );
}
