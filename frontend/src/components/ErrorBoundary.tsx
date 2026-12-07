/* frontend/src/components/ErrorBoundary.tsx — catches React render errors
 * so a component crash doesn't take down the whole Electron renderer.
 */
import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            display: 'flex',
            height: '100%',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#2A1F2E',
            color: '#FF4500',
            flexDirection: 'column',
            gap: 12,
            padding: 24,
          }}
        >
          <div style={{ fontSize: 24, fontWeight: 800 }}>BitPads encountered an error</div>
          <div style={{ fontSize: 14, color: '#B9A8B8', maxWidth: 500, textAlign: 'center' }}>
            {this.state.error?.message ?? 'Unknown error'}
          </div>
          <button
            onClick={() => window.location.reload()}
            style={{
              padding: '8px 16px',
              background: '#DA70D6',
              color: '#2A1F2E',
              border: '2px solid #F0E6D2',
              borderRadius: 6,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
