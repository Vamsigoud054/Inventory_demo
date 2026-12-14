import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';

interface StoredEnvelope {
  version: number;
  hasMutations: boolean;
  explicitReset: boolean;
  updatedAt: string;
  state: unknown | null;
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), '.ayksa-data');
const DATA_FILE = path.join(DATA_DIR, 'inventory-state.json');

function hasOperationalRecords(candidate: unknown): boolean {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Record<string, unknown>;
  const keys = [
    'products',
    'purchaseOrders',
    'salesOrders',
    'transfers',
    'grns',
    'inwards',
    'outwards',
    'adjustments',
  ];
  return keys.some((k) => Array.isArray(obj[k]) && (obj[k] as unknown[]).length > 0);
}

function loadEnvelope(): StoredEnvelope {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as StoredEnvelope;
      if (parsed && typeof parsed.version === 'number') {
        return {
          version: parsed.version,
          hasMutations: hasOperationalRecords(parsed.state),
          explicitReset: Boolean(parsed.explicitReset),
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          state: parsed.state ?? null,
        };
      }
    }
  } catch {
    // Ignore corrupt disk snapshot and start fresh
  }
  return {
    version: 0,
    hasMutations: false,
    explicitReset: false,
    updatedAt: new Date().toISOString(),
    state: null,
  };
}

function saveEnvelope(envelope: StoredEnvelope): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(envelope), 'utf8');
  } catch {
    // Ignore disk persistence errors in ephemeral environments
  }
}

function isValidInventoryState(candidate: unknown): boolean {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Record<string, unknown>;
  return Array.isArray(obj.products) && Array.isArray(obj.warehouses);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  let currentEnvelope: StoredEnvelope = loadEnvelope();
  const sseClients = new Set<Response>();

  const broadcastStateVersion = (envelope: StoredEnvelope) => {
    const payload = JSON.stringify({
      version: envelope.version,
      hasMutations: envelope.hasMutations,
      updatedAt: envelope.updatedAt,
    });
    for (const client of sseClients) {
      try {
        client.write(`event: state\ndata: ${payload}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, version: currentEnvelope.version });
  });

  app.get('/api/state', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(currentEnvelope);
  });

  app.get('/api/state/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(
      `event: state\ndata: ${JSON.stringify({
        version: currentEnvelope.version,
        hasMutations: currentEnvelope.hasMutations,
        updatedAt: currentEnvelope.updatedAt,
      })}\n\n`
    );

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  app.put('/api/state', (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      state?: unknown;
      hasMutations?: boolean;
      force?: boolean;
    };

    if (!isValidInventoryState(body.state)) {
      res.status(400).json({ ok: false, error: 'Invalid inventory state payload.' });
      return;
    }

    const nextHasOps = hasOperationalRecords(body.state);
    const isExplicitReset = Boolean(body.force);

    currentEnvelope = {
      version: currentEnvelope.version + 1,
      hasMutations: nextHasOps,
      explicitReset: isExplicitReset ? true : nextHasOps ? false : currentEnvelope.explicitReset,
      updatedAt: new Date().toISOString(),
      state: body.state,
    };

    saveEnvelope(currentEnvelope);
    broadcastStateVersion(currentEnvelope);

    res.json({
      ok: true,
      version: currentEnvelope.version,
      hasMutations: currentEnvelope.hasMutations,
      updatedAt: currentEnvelope.updatedAt,
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AYKSA Inventory server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AYKSA Inventory server:', err);
  process.exit(1);
});
