import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import './style.css';
const queryClient = new QueryClient();
export default function LokiModule() {
  return <QueryClientProvider client={queryClient}><BrowserRouter basename="/task-master"><App /></BrowserRouter></QueryClientProvider>;
}
