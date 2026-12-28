import React from 'react';

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[CryptoTick] ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-4 text-xs bg-[var(--ct-canvas)] text-[var(--ct-text)]">
          <p className="font-semibold text-[var(--ct-red)] mb-2">Terminal encountered an error.</p>
          <pre className="whitespace-pre-wrap ct-mono text-[11px] bg-[var(--ct-surface)] border border-[var(--ct-border)] p-2.5 rounded-md overflow-auto">
            {this.state.error?.message || String(this.state.error)}
          </pre>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
