import 'dotenv/config';

import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { createServer as createHttpsServer } from 'node:https';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import app from './server/app.js';

const startLocalServer = async () => {
  const port = Number(process.env.PORT || 3001);
  const isProduction = process.env.NODE_ENV === 'production';
  const shouldUseHttps = !isProduction && process.env.NODE_ENV !== 'test';
  const httpsServer = shouldUseHttps ? (() => {
    const certificatePath = path.resolve(process.cwd(), '.certs/localhost.pem');
    const privateKeyPath = path.resolve(process.cwd(), '.certs/localhost-key.pem');
    if (!existsSync(certificatePath) || !existsSync(privateKeyPath)) {
      throw new Error('Local HTTPS certificates are missing. Run "mkcert -install" once, then "npm run dev:cert".');
    }
    return createHttpsServer({
      cert: readFileSync(certificatePath),
      key: readFileSync(privateKeyPath),
    }, app);
  })() : undefined;

  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(httpsServer && process.env.DISABLE_HMR !== 'true' ? { hmr: { server: httpsServer } } : {}),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  if (httpsServer) {
    httpsServer.listen(port, 'localhost', () => {
      console.log(`Server running at https://localhost:${port}`);
    });
  } else {
    app.listen(port, '0.0.0.0', () => {
      console.log(`Server running on http://0.0.0.0:${port}`);
    });
  }
};

startLocalServer().catch((error: unknown) => {
  console.error('[GeoProof] Local server startup failed:', error);
  process.exitCode = 1;
});
