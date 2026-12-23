import { Component, type ErrorInfo, type ReactNode } from 'react';
import { btnGhost } from './ui';

interface Props { name: string; children: ReactNode }
interface State { error: Error | null }

/** Keeps one broken panel from taking down the whole app, and shows the real error text. */
export class SafeView extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Indofile panel "${this.props.name}" crashed`, error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-5 text-sm">
        <div className="mb-1 font-bold text-rose-300">Panel &quot;{this.props.name}&quot; gagal ditampilkan</div>
        <pre className="mb-3 max-h-40 overflow-auto whitespace-pre-wrap text-xs text-app-text-secondary">{String(this.state.error.stack || this.state.error.message)}</pre>
        <button type="button" className={btnGhost} onClick={() => this.setState({ error: null })}>Coba lagi</button>
      </div>
    );
  }
}
