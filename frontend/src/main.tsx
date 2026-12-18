import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import './styles/tokens.css';
import './styles/app.css';
import './styles/financial-workspace.css';
import './styles/mobile-navigation.css';
import './styles/side-drawer.css';
import './styles/movements.css';
import './styles/theme-transition.css';
import './styles/landing.css';
// import './styles/legal.css'; // Uso privado: estilos de documentos legales suspendidos.
import './styles/products.css';
import './styles/card-statements.css';
import './styles/projections.css';
import './styles/calendar.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App/></StrictMode>);
