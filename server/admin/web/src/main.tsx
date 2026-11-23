import { StrictMode } from 'react';
import { term } from '@district17/survival-engine/startup';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { Theme } from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';
import { App } from './App';
import './style.css';

document.title = `${term('game.title')} · 游戏管理`;

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <BrowserRouter>
      <Theme accentColor="teal" grayColor="slate" radius="medium" appearance="light" hasBackground={false}>
        <App />
      </Theme>
    </BrowserRouter>
  </StrictMode>
);
