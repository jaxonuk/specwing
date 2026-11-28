import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Inventory, findProduct } from './inventory.ts';
import { CartService, DomainError } from './cart.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, '..', 'public');

function revision(): string {
  if (process.env.SPECWING_REVISION) return process.env.SPECWING_REVISION;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: here, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json') {
  const text = type === 'application/json' ? JSON.stringify(body) : String(body);
  res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' });
  res.end(text);
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let data = '';
  for await (const chunk of req) data += chunk;
  return data ? JSON.parse(data) : {};
}

const STATIC: Record<string, string> = {
  '/static/picker.js': 'text/javascript',
  '/static/styles.css': 'text/css',
};

export function createApp(inventory = new Inventory()): { server: Server; carts: CartService } {
  const carts = new CartService(inventory);
  const rev = revision();
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const p = url.pathname;
      if (p === '/__health') return send(res, 200, { ok: true });
      if (p === '/__revision') return send(res, 200, { revision: rev });
      if (p === '/') {
        res.writeHead(302, { location: '/products/classic-tee' });
        return res.end();
      }
      if (STATIC[p]) return send(res, 200, readFileSync(path.join(publicDir, path.basename(p))), STATIC[p]);
      const page = p.match(/^\/products\/([a-z0-9-]+)$/);
      if (page && req.method === 'GET') {
        if (!findProduct(page[1]!)) return send(res, 404, 'Not found', 'text/plain');
        return send(res, 200, readFileSync(path.join(publicDir, 'product.html'), 'utf8').replace('{{REVISION}}', rev.slice(0, 7)), 'text/html');
      }
      const api = p.match(/^\/api\/products\/([a-z0-9-]+)$/);
      if (api && req.method === 'GET') {
        const product = findProduct(api[1]!);
        if (!product) return send(res, 404, { error: 'NOT_FOUND' });
        return send(res, 200, { ...product, stock: inventory.stockFor(product.slug) });
      }
      if (p === '/api/carts' && req.method === 'POST') return send(res, 201, { id: carts.open() });
      const cart = p.match(/^\/api\/carts\/([a-z0-9-]+)(\/items)?$/);
      if (cart && req.method === 'GET' && !cart[2]) return send(res, 200, { lines: carts.lines(cart[1]!) });
      if (cart && req.method === 'POST' && cart[2]) {
        const body = await readJson(req);
        const lines = carts.add(cart[1]!, {
          slug: String(body.slug), color: String(body.color), size: String(body.size), qty: Number(body.qty ?? 1),
        });
        return send(res, 200, { lines });
      }
      return send(res, 404, { error: 'NOT_FOUND' });
    } catch (e) {
      if (e instanceof DomainError) return send(res, e.code === 'CART_NOT_FOUND' ? 404 : 409, { error: e.code, message: e.message });
      return send(res, 500, { error: 'INTERNAL', message: (e as Error).message });
    }
  });
  return { server, carts };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4310);
  createApp().server.listen(port, '127.0.0.1', () => {
    console.log(`Storefront listening on http://127.0.0.1:${port} (revision ${revision().slice(0, 7)})`);
  });
}
