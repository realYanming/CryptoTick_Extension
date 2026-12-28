import '../index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import ErrorBoundary from '../components/ErrorBoundary';
import TerminalApp from '../components/TerminalApp';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <TerminalApp mode="sidepanel" />
    </ErrorBoundary>
  </React.StrictMode>,
);
