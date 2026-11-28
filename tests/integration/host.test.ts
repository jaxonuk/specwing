import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import path from 'node:path';
import { ROOT, tmpData, BRIEF } from './helpers.ts';

test('coordinator host: RPC protocol, persisted events stream, idempotent assign, clean shutdown', async () => {
  const dataDir = tmpData('host');
  const child = fork(path.join(ROOT, 'tests/integration/host-shim.ts'), ['--data-dir', dataDir, '--fixtures', path.join(ROOT, 'fixtures'), '--sample', path.join(ROOT, 'sample/storefront')], {
    execArgv: ['--no-warnings'], env: { ...process.env }, stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  let id = 0;
  const pending = new Map<number, (m: any) => void>();
  const events: any[] = [];
  let ready!: () => void;
  const readyP = new Promise<void>((r) => (ready = r));
  child.on('message', (m: any) => {
    if (m.type === 'reply') pending.get(m.id)?.(m), pending.delete(m.id);
    if (m.type === 'event') events.push(m.event);
    if (m.type === 'ready') ready();
  });
  const rpc = (method: string, params: unknown = {}) =>
    new Promise<any>((resolve, reject) => {
      const n = ++id;
      pending.set(n, (m) => (m.error ? reject(new Error(m.error)) : resolve(m.result)));
      child.send({ id: n, method, params });
    });
  await readyP;
  await assert.rejects(rpc('dropDatabase'), /Unknown method/);
  const p = await rpc('createSampleProject');
  await rpc('saveRule', { projectId: p.id, topic: 'Unavailable inventory', rule: 'Show it disabled' });
  const a = await rpc('assignTask', { projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'host-1' });
  const b = await rpc('assignTask', { projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'host-1' });
  assert.equal(a.id, b.id);
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline && !events.some((e) => e.taskId === a.id && e.data?.status === 'delivered')) await new Promise((r) => setTimeout(r, 100));
  const detail = await rpc('taskDetail', { taskId: a.id });
  assert.equal(detail.task.status, 'delivered');
  // Events seen live equal the persisted sequence (persist first, then notify).
  const persisted = await rpc('eventsAfter', { cursor: 0 });
  assert.deepEqual(events.map((e) => e.seq), persisted.map((e: any) => e.seq));
  assert.equal(await rpc('shutdown'), true);
  child.kill();
});
