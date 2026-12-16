import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import handler from '../api/[...path]';
import { createApiApp } from './app';

const startServer = async (app: ReturnType<typeof createApiApp>) => {
  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
};

const stopServer = async (server: ReturnType<typeof createServer>) =>
  new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });

describe('Vercel serverless API adapter', () => {
  it('serves the existing health endpoint through the exported Express app', async () => {
    const { server, baseUrl } = await startServer(handler);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).status, 'ok');
    } finally {
      await stopServer(server);
    }
  });

  it('keeps solve and proof verification routes available through the adapter', async () => {
    const { server, baseUrl } = await startServer(handler);
    try {
      const solveResponse = await fetch(`${baseUrl}/api/solve-geometry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ textInput: 'Rectangle length 12 m, width 7 m.' }),
      });
      const solution = await solveResponse.json() as { finalAnswer?: string };
      assert.equal(solveResponse.status, 200);
      assert.equal(solution.finalAnswer, 'Area = 84 m²; perimeter = 38 m.');

      const verifyResponse = await fetch(`${baseUrl}/api/verify-proof`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          unknownGoal: 'BD = DC',
          knownInformation: ['D is the midpoint of BC'],
          proofSteps: [{
            stepNumber: 1,
            statement: 'BD = DC',
            reason: 'Definition of midpoint',
            verified: false,
          }],
          diagram: {
            points: [],
            segments: [],
            relationships: {
              midpoints: [{ pointId: 'D', segmentP1: 'B', segmentP2: 'C' }],
            },
          },
        }),
      });
      const verification = await verifyResponse.json() as { status?: string };
      assert.equal(verifyResponse.status, 200);
      assert.equal(verification.status, 'VERIFIED');
    } finally {
      await stopServer(server);
    }
  });

  it('does not use localhost Ollama in Vercel mode and rejects oversized JSON bodies', async () => {
    for (const ollamaUrl of [null, 'http://127.0.0.1:11434']) {
      const { server, baseUrl } = await startServer(createApiApp({ isVercel: true, ollamaUrl }));
      try {
        const ollamaResponse = await fetch(`${baseUrl}/api/solve-geometry`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ modelMode: 'ollama', textInput: 'State the triangle midpoint theorem.' }),
        });
        assert.equal(ollamaResponse.status, 503);
        assert.match((await ollamaResponse.json()).error, /Ollama.*Vercel|localhost/i);

        const largeBodyResponse = await fetch(`${baseUrl}/api/solve-geometry`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ textInput: 'x', imageData: 'a'.repeat(4_300_000) }),
        });
        assert.equal(largeBodyResponse.status, 413);
        assert.match((await largeBodyResponse.json()).error, /too large/i);
      } finally {
        await stopServer(server);
      }
    }
  });
});
