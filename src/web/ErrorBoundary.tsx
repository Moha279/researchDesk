import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
}

/** Top-level bilingual error boundary so a render bug shows a recovery screen instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI render error:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const isAr = typeof document !== 'undefined' && document.documentElement.lang === 'ar';
    return (
      <main className="main">
        <section className="panel empty" role="alert">
          <p className="title" role="heading" aria-level={1}>
            {isAr ? 'حدث خطأ غير متوقع في هذه الصفحة' : 'Something went wrong on this page'}
          </p>
          <p className="muted">
            {isAr
              ? 'بياناتك محفوظة بأمان. أعد تحميل الصفحة أو عد إلى صفحة البحث.'
              : 'Your saved data is safe. Reload the page or go back to Search.'}
          </p>
          <div className="empty-actions">
            <button type="button" className="btn primary" onClick={() => window.location.reload()}>
              {isAr ? 'إعادة تحميل الصفحة' : 'Reload page'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                this.setState({ hasError: false });
                window.location.hash = '#/search';
              }}
            >
              {isAr ? 'العودة إلى البحث' : 'Go to Search'}
            </button>
          </div>
        </section>
      </main>
    );
  }
}
