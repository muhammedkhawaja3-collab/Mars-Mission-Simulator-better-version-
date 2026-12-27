import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import App from './App.jsx';
import { restorePlan, savedPlan } from './state/savedPlan.js';

const start = (kept) =>
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App initialState={restorePlan(kept?.plan ?? savedPlan())} />
    </React.StrictMode>,
  );

// Hosted as a Claude artifact, a new version reloads the page: hand the plan over.
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ plan: savedPlan() }));
if (hot?.ready) hot.ready(start);
else start(hot?.data);
