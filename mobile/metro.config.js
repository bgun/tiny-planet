// Learn more https://docs.expo.dev/guides/customizing-metro
const http = require('node:http');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * Proxy /game/* to the Vite dev server, so the game rides the same tunnel as Metro
 * (`npm run dev:tunnel`). Vite must run with GAME_BASE=/game/. WebSocket HMR isn't proxied,
 * so the game won't hot-reload over the tunnel; reload the app in Expo Go instead.
 */
const GAME_PORT = Number(process.env.GAME_PORT ?? 5173);
const GAME_PREFIX = '/game/';

const proxyToGame = (req, res) => {
  const upstream = http.request(
    {
      host: 'localhost',
      port: GAME_PORT,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: `localhost:${GAME_PORT}` },
    },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    },
  );
  upstream.on('error', (e) => {
    res.writeHead(502, { 'content-type': 'text/plain' });
    res.end(`Game dev server unreachable on :${GAME_PORT} (${e.message})`);
  });
  req.pipe(upstream);
};

const originalEnhance = config.server?.enhanceMiddleware;
config.server = {
  ...config.server,
  enhanceMiddleware: (middleware, server) => {
    const base = originalEnhance?.(middleware, server) ?? middleware;
    return (req, res, next) => (req.url?.startsWith(GAME_PREFIX) ? proxyToGame(req, res) : base(req, res, next));
  },
};

module.exports = config;
