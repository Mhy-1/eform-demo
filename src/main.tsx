import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Studio } from './studio/Studio';
import './studio/studio.css';

const asked = new URLSearchParams(location.search);
const start = asked.get('lang') === 'ar' ? 'ar' : 'en';
document.documentElement.lang = start;
document.documentElement.dir = start === 'ar' ? 'rtl' : 'ltr';
if (asked.get('only') === 'pad') document.documentElement.dataset.only = 'pad';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Studio start={start} />
  </StrictMode>,
);
