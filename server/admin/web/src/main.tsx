import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { Theme } from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';
import { App } from './App';
import './style.css';

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <BrowserRouter>
      <Theme accentColor="teal" grayColor="slate" radius="medium" appearance="light" hasBackground={false}>
        <App />
      </Theme>
    </BrowserRouter>
  </StrictMode>
);
