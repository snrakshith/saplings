import App from './App.jsx';
import './index.css';

// Reuse the existing editor and its providers in Loki's single React root.
export default function LokiModule() {
  return <App />;
}
