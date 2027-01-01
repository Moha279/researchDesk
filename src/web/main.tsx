import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { I18nProvider } from './i18n.tsx';
import { NichesProvider } from './niches-context.tsx';
import { ThemeProvider } from './theme.ts';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <I18nProvider>
        <NichesProvider>
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
        </NichesProvider>
      </I18nProvider>
    </ThemeProvider>
  </StrictMode>,
);
