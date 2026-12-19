import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { useState } from 'react';
import { I18nProvider } from '../i18n/I18nProvider';
import { ThemePreferenceProvider } from '../theme/ThemeProvider';
import { AppBoundary } from './PageError';
import { createAppRouter, type AppRouter } from './router';

/**
 * Root of the app. Provider order matters: the query cache is outermost so every provider and
 * route shares it; i18n wraps the theme so Astryx components get the active locale. `router` is
 * injectable for tests.
 */
export function App({ router }: { router?: AppRouter }) {
  const [queryClient] = useState(() => new QueryClient());
  const [appRouter] = useState(() => router ?? createAppRouter());
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <ThemePreferenceProvider>
          <AppBoundary>
            <RouterProvider router={appRouter} />
          </AppBoundary>
        </ThemePreferenceProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
