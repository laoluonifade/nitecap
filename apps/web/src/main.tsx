import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { wakeApi } from './lib/api';
import './styles/index.css';

wakeApi();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
