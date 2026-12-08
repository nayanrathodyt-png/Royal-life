import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { initDatabase } from './src/server/db.ts';
import { apiRouter } from './src/server/routes.ts';
import { initRealtime } from './src/server/realtime.ts';

async function bootstrap() {
  initDatabase();

  const app = express();
  const server = http.createServer(app);

  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRouter);

  initRealtime(server);

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Royal Life server listening on http://0.0.0.0:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Royal Life server:', err);
  process.exit(1);
});
