import http from 'node:http';
import { loadServerConfig } from './config.ts';
import { DisputesBackendStore, handleApiRequest } from './routes.ts';

const config = loadServerConfig();
const store = new DisputesBackendStore(config);

const server = http.createServer(async (req, res) => {
  const method = req.method ?? 'GET';
  const url = (req.url ?? '/').split('?')[0] ?? '/';

  res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-role, x-user-id');

  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let body: Record<string, unknown> | null = null;
  if (method === 'POST') {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (raw.length > 0) {
      try {
        body = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON request body' }));
        return;
      }
    }
  }

  const roleHeader = typeof req.headers['x-role'] === 'string' ? req.headers['x-role'] : undefined;
  const userIdHeader =
    typeof req.headers['x-user-id'] === 'string' ? req.headers['x-user-id'] : undefined;
  const result = await handleApiRequest(method, url, body, config, store, {
    role: roleHeader as import('../src/domain/types.ts').Role | undefined,
    userId: userIdHeader,
  });
  res.writeHead(result.status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(result.body));
});

server.listen(config.port, () => {
  console.log(
    `[Ridgeway Backend] Listening on :${config.port} (mode=${config.agentExecutionMode}, primary=${config.primaryModel})`
  );
});
