import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { isDemo } from './web/demo';
import { createHttpApi, signedIn } from './web/httpApi';
import { Login } from './web/Login';
import './styles.css';

const element = document.getElementById('root');
if (!element) throw new Error('Missing root element');
const root = createRoot(element);
const show = (content: React.ReactNode): void => {
  root.render(<StrictMode>{content}</StrictMode>);
};

const server = import.meta.env.VITE_API_URL;

function open(address: string): void {
  window.assistant = createHttpApi(address);
  show(<App />);
}

if (!isDemo) show(<App />);
else if (!server) show(<p>This build has no server address. Set VITE_API_URL and build again.</p>);
else if (signedIn()) open(server);
else show(<Login server={server} onDone={() => { open(server); }} />);
