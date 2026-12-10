import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { LmsProvider } from './context/LmsContext.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ToastContainer } from './components/common/ToastContainer.jsx';
import './index.css';
export default function LokiModule() {
  return <BrowserRouter basename="/lms"><ToastProvider><AuthProvider><LmsProvider><App /><ToastContainer /></LmsProvider></AuthProvider></ToastProvider></BrowserRouter>;
}
