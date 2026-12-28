import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application error boundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas px-6 py-16 text-fg">
          <div className="max-w-lg rounded-lg border border-frame bg-panel p-8 shadow-xl">
            <p className="font-mono text-xs uppercase tracking-widest text-accent-gold">
              VANFIREZ MUSEUM
            </p>
            <h1 className="mt-2 font-serif text-3xl font-semibold text-fg">
              Something went wrong
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-fg-muted">
              A view could not be loaded right now. Try refreshing the page or
              returning to the storefront.
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-6 min-h-[42px] rounded-md bg-cta px-5 py-2.5 text-xs font-semibold text-cta-ink transition-colors hover:bg-cta-hover cursor-pointer"
            >
              Reload Storefront
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
