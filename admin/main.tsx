import { createRoot } from 'react-dom/client';
import Admin from './Admin';
import './admin.css';
import { store } from './server';

createRoot(document.getElementById('root')!).render(<Admin store={store} />);
