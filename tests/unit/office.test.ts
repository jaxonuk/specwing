import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { heuristicPlan, parsePlan } from '../../src/core/office.ts';
import { guessRoles } from '../../src/shared/office.ts';
import { Coordinator } from '../../src/core/coordinator.ts';
import type { Worker } from '../../src/core/types.ts';

const w = (id: string, role: Worker['role'], name: string): Worker => ({
  id, name, role, instructions: '', connectionId: 'conn_fixture', model: null, active: true, archived: false, operations: ['read', 'write'], projectScope: null, version: 1,
});
const team = [w('wrk_a', 'designer', 'Zoe'), w('wrk_b', 'motion', 'Max'), w('wrk_c', 'writer', 'Ella')];

test('guessRoles reads English and Vietnamese', () => {
  assert.equal(guessRoles('Make a 30s launch video')[0], 'motion');
  assert.equal(guessRoles('thiết kế giao diện trang chủ')[0], 'designer');
});

test('heuristic plan routes to a matching free member', () => {
  const p = heuristicPlan('Make a launch video and write the blog post', team, new Set(), 'An');
  assert.deepEqual(p.assignments.map((a) => a.workerId).sort(), ['wrk_b', 'wrk_c']);
});

test('heuristic plan suggests hiring when nobody fits', () => {
  const p = heuristicPlan('Fix the crash in the checkout API', team, new Set(), '');
  assert.equal(p.assignments.length, 0);
  assert.match(p.reply, /Hire a Developer/);
});

test('parsePlan keeps only known ids, one per member', () => {
  const text = 'ok\n```json\n{"reply":"Done","assignments":[{"workerId":"wrk_a","title":"t","brief":"b"},{"workerId":"wrk_a","title":"t2","brief":"b2"},{"workerId":"nope","brief":"x"}],"ask":null}\n```';
  const p = parsePlan(text, team)!;
  assert.equal(p.reply, 'Done');
  assert.deepEqual(p.assignments.map((a) => a.title), ['t']);
});

test('the office has a manager and the owner can talk to it', async () => {
  process.env.SPECWING_JOB_PACE = '5';
  const c = new Coordinator({ dataDir: mkdtempSync(path.join(os.tmpdir(), 'sw-office-')), fixturesRoot: 'fixtures', sampleTemplate: 'sample/storefront' });
  await c.bootstrap();
  assert.ok(c.officeState().managerId);
  const p = await c.createWorkspace('Test studio');
  c.hireRoles(['designer'], 'conn_fixture');
  c.officeSend({ text: 'Design a new pricing page', projectId: p.id });
  for (let i = 0; i < 100 && c.officeState().thread.some((m) => m.pending); i++) await new Promise((r) => setTimeout(r, 20));
  const reply = c.officeState().thread.at(-1)!;
  assert.equal(reply.from, 'manager');
  assert.equal(reply.handoffs.length, 1);
  assert.ok(reply.handoffs[0]!.jobId);
  for (const j of c.store.listJobs(10)) c.cancelJob(j.id);
  for (let i = 0; i < 200 && c.store.listJobs(10).some((j) => j.status === 'running'); i++) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 50));
  await c.shutdown();
});

test('owners can add their own roles, departments and use cases, and the manager routes to them', async () => {
  process.env.SPECWING_JOB_PACE = '5';
  const c = new Coordinator({ dataDir: mkdtempSync(path.join(os.tmpdir(), 'sw-cat-')), fixturesRoot: 'fixtures', sampleTemplate: 'sample/storefront' });
  await c.bootstrap();
  c.setCatalog({
    departments: [{ id: 'dept_kitchen', label: 'Kitchen', blurb: 'Menu work', color: '#f59e0b' }, { id: 'creative', label: 'Design team' }],
    roles: [{ id: 'role_menu', label: 'Menu photographer', department: 'dept_kitchen', instructions: 'Shoot the menu.', keywords: ['new dish', 'menu'] }],
    packs: [{ kind: 'case_restaurant', label: 'Restaurant', roles: ['role_menu', 'writer'] }],
  });
  const { DEPARTMENTS, ROLE_BY_ID } = await import('../../src/shared/roles.ts');
  const { OFFICE_PACKS } = await import('../../src/shared/office.ts');
  assert.equal(DEPARTMENTS.find((d) => d.id === 'creative')!.label, 'Design team');
  assert.equal(ROLE_BY_ID.role_menu!.department, 'dept_kitchen');
  assert.ok(OFFICE_PACKS.some((p) => p.kind === 'case_restaurant'));
  assert.equal(c.setWorkspaceProfile({ kind: 'case_restaurant' }).kind, 'case_restaurant');
  const p = await c.createWorkspace('Pho 24');
  const [w] = c.hireRoles(['role_menu'], 'conn_fixture');
  c.officeSend({ text: 'Shoot photos of the new dish this week', projectId: p.id });
  for (let i = 0; i < 100 && c.officeState().thread.some((m) => m.pending); i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(c.officeState().thread.at(-1)!.handoffs[0]?.workerId, w!.id);
  for (const j of c.store.listJobs(10)) c.cancelJob(j.id);
  for (let i = 0; i < 200 && c.store.listJobs(10).some((j) => j.status === 'running'); i++) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 50));
  c.setCatalog({ departments: [], roles: [], packs: [] });
  await c.shutdown();
});
