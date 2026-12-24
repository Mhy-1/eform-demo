import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import vercel from './vercel.json' with { type: 'json' };

/** The preview answers with the headers of the live site, so the browser tests run under the same policy. */
const headers = Object.fromEntries(
  vercel.headers.filter(({ source }) => source === '/(.*)').flatMap((rule) => rule.headers.map(({ key, value }) => [key, value])),
);

export default defineConfig({
  plugins: [react()],
  build: { target: ['chrome111', 'safari16.4', 'firefox121'], assetsInlineLimit: 2048 },
  preview: { headers },
});
