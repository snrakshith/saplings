import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './app/App.tsx';
import { SessionProvider } from './app/session.tsx';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing SAP application root');
createRoot(root).render(<StrictMode><BrowserRouter><SessionProvider><App /></SessionProvider></BrowserRouter></StrictMode>);
