import '../index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import ErrorBoundary from '../components/ErrorBoundary';
import TerminalApp from '../components/TerminalApp';
import type { ViewMode } from '../types/cryptotick';

const params = new URLSearchParams(window.location.search);
const mode: ViewMode = params.get('mode') === 'pin' ? 'pin' : 'popup';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <TerminalApp mode={mode} />
    </ErrorBoundary>
  </React.StrictMode>,
);
