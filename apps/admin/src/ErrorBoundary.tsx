import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

/**
 * Last line of defence: if any component throws while rendering, show the error instead of
 * a blank page. Without this a render error unmounts the whole tree and the preview is empty.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Admin UI crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="splash">
        <div className="auth-card">
          <h1 className="auth-title">Something went wrong</h1>
          <p className="muted">The page failed to render. Details are in the browser console.</p>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, margin: 0 }}>{this.state.error.message}</pre>
          <button type="button" className="btn" onClick={() => window.location.assign('/')}>
            Reload
          </button>
        </div>
      </div>
    );
  }
}
