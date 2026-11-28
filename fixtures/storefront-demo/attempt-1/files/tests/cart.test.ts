import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/server.ts';
import { Inventory } from '../src/inventory.ts';

async function withApp(fn: (base: string, inv: Inventory) => Promise<void>) {
  const inv = new Inventory();
  const { server } = createApp(inv);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn(base, inv);
  } finally {
    server.close();
  }
}

const add = (base: string, cart: string, color: string, size: string) =>
  fetch(`${base}/api/carts/${cart}/items`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: 'classic-tee', color, size, qty: 1 }),
  });

test('AC-3: a cart opened before the final unit sold rejects the now-unavailable variant', async () => {
  await withApp(async (base, inv) => {
    const { id } = await (await fetch(`${base}/api/carts`, { method: 'POST' })).json();
    inv.sell('classic-tee', 'White', 'M', 3); // the last units sell elsewhere
    const res = await add(base, id, 'White', 'M');
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error, 'VARIANT_UNAVAILABLE');
  });
});

test('AC-3: Black / M with zero stock is rejected by the cart API', async () => {
  await withApp(async (base) => {
    const { id } = await (await fetch(`${base}/api/carts`, { method: 'POST' })).json();
    const res = await add(base, id, 'Black', 'M');
    assert.equal(res.status, 409);
  });
});

test('AC-4: an in-stock variant (White / M) is added normally', async () => {
  await withApp(async (base) => {
    const { id } = await (await fetch(`${base}/api/carts`, { method: 'POST' })).json();
    const res = await add(base, id, 'White', 'M');
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).lines, [{ slug: 'classic-tee', color: 'White', size: 'M', qty: 1 }]);
  });
});
