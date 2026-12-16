import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Listen on the LAN so the Expo shell on a phone can load it.
  // `npm run dev:tunnel` proxies the game through Metro at /game/. The proxy can't carry
  // the HMR websocket, so hot reload is off in that mode.
  base: process.env.GAME_BASE ?? '/',
  server: { host: true, port: 5173, strictPort: true, hmr: !process.env.GAME_BASE },
});
