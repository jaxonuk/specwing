import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

/** Never leave the window blank: show what broke and a way out. */
class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidMount() {
    window.addEventListener('error', (e) => this.setState({ error: e.error ?? new Error(e.message) }));
    window.addEventListener('unhandledrejection', (e) => { if (!document.getElementById('root')?.childElementCount) this.setState({ error: e.reason instanceof Error ? e.reason : new Error(String(e.reason)) }); });
  }
  render() {
    const e = this.state.error;
    if (!e) return this.props.children;
    const stale = /office|catalog/i.test(e.message);
    return (
      <div className="crash">
        <h1>Specwing Studio hit a problem</h1>
        <p>{stale
          ? 'The background service looks older than this window. Quit Specwing completely (stop pnpm dev if it is running) and start it again.'
          : 'Something in the window failed to load. Reloading usually fixes it; if not, copy the details below and send them over.'}</p>
        <pre>{`${e.message}\n\n${(e.stack ?? '').split('\n').slice(1, 8).join('\n')}`}</pre>
        <div>
          <button className="btn btn-primary" onClick={() => location.reload()}>Reload</button>
          <button className="btn" onClick={() => void navigator.clipboard?.writeText(`${e.message}\n${e.stack ?? ''}`)}>Copy details</button>
        </div>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(<Boundary><App /></Boundary>);
