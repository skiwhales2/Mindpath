import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { apiRouter } from './server/routes.ts';

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '25mb' }));
  app.use('/api', apiRouter);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Vite 8 still injects /@vite/client with a ws://...:24678 connect call even when
    // hmr: false and ws: false are set. Neutralize only the WebSocket connection while
    // keeping updateStyle/removeStyle/injectQuery/createHotContext intact.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code
          .replace(/transport\.connect\(createHMRHandler\(handleMessage\)\);?/g, '/* hmr ws disabled */')
          .replace(/await wsTransport\.connect\(handlers\);?/g, 'return;')
          .replace(/throw new SendBeforeConnectError\("send was called before connect"\);?/g, 'return;')
          .replace(/new WebSocket\([^)]*\)/g, 'null');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`MindPath server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MindPath server:', err);
  process.exit(1);
});
