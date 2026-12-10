import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';
export default function LokiModule({ basename = '/forma' }: { basename?: string }) {
  return <BrowserRouter basename={basename}><App /></BrowserRouter>;
}
