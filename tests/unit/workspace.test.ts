import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_DEFS, ROLE_BY_ID, SQUADS, PIPELINE_ROLES, DEPARTMENTS } from '../../src/shared/roles.ts';
import { QUICK_ACTIONS, SKILL_CATALOG, MCP_PRESETS } from '../../src/shared/catalog.ts';
import { PERMISSIONS } from '../../src/core/types.ts';
import { defaultTeam, squadWorkers, capabilityMismatch } from '../../src/core/team.ts';
import { geminiAdapter, geminiArgs, describeEvent } from '../../src/core/adapters/cli.ts';
import { providerEnv, setProviderSecrets, hasProviderSecret, maskKey } from '../../src/core/secrets.ts';

test('roles: every role has a department, known permissions and catalog loadouts', () => {
  const ops = new Set(PERMISSIONS.map((p) => p.id));
  const skills = new Set(SKILL_CATALOG.map((s) => s.id));
  const mcp = new Set(MCP_PRESETS.map((m) => m.id));
  for (const r of ROLE_DEFS) {
    assert.ok(DEPARTMENTS.some((d) => d.id === r.department), r.id);
    for (const o of r.operations) assert.ok(ops.has(o), `${r.id}: ${o}`);
    for (const s of r.skills) assert.ok(skills.has(s), `${r.id}: skill ${s}`);
    for (const m of r.mcp) assert.ok(mcp.has(m), `${r.id}: mcp ${m}`);
    assert.match(r.color, /^#[0-9a-f]{6}$/i);
  }
  for (const sq of SQUADS) for (const r of sq.roles) assert.ok(ROLE_BY_ID[r], `${sq.id}: ${r}`);
  for (const a of QUICK_ACTIONS) assert.ok(ROLE_BY_ID[a.role], `${a.id}: ${a.role}`);
});

test('team: first run hires the pipeline only; squads get unique names', () => {
  assert.deepEqual(defaultTeam('c').map((w) => w.role), PIPELINE_ROLES);
  const taken = new Set<string>();
  const a = squadWorkers('creative', 'c', taken);
  const b = squadWorkers('creative', 'c', taken);
  const names = [...a, ...b].map((w) => w.name);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(a.map((w) => w.role), ['designer', 'graphic', 'motion', 'writer']);
  assert.equal(capabilityMismatch(a[0]!, 'designer', 'p'), null);
  assert.throws(() => squadWorkers('nope', 'c', taken), /Unknown squad/);
});

test('gemini: headless args respect write and command permissions', () => {
  const base: any = { worker: { operations: ['read', 'write'], model: null }, writable: true, extras: { skills: [{ dir: '/s/a' }] } };
  const a = geminiArgs(base);
  assert.ok(a.includes('--output-format') && a.includes('stream-json'));
  assert.deepEqual(a.slice(a.indexOf('--approval-mode'), a.indexOf('--approval-mode') + 2), ['--approval-mode', 'auto_edit']);
  assert.ok(geminiArgs({ ...base, worker: { operations: ['write', 'run_commands'], model: 'gemini-2.5-pro' } }).includes('yolo'));
  assert.ok(!geminiArgs({ ...base, writable: false }).includes('--approval-mode'));
  assert.ok(a.includes('--include-directories'));
});

test('gemini: stream-json output is parsed into text, model and usage', () => {
  const out = [
    JSON.stringify({ type: 'init', session_id: 's', model: 'gemini-2.5-pro' }),
    JSON.stringify({ type: 'message', role: 'assistant', content: 'Hel', delta: true }),
    JSON.stringify({ type: 'message', role: 'assistant', content: 'lo', delta: true }),
    JSON.stringify({ type: 'result', status: 'success', stats: { total_tokens: 30, input_tokens: 20, output_tokens: 10 } }),
  ].join('\n');
  const r = (geminiAdapter as any).spec.parse(out);
  assert.equal(r.text, 'Hello');
  assert.equal(r.model, 'gemini-2.5-pro');
  assert.deepEqual([r.usage.inputTokens, r.usage.outputTokens], [20, 10]);
  assert.equal(r.error, null);
  assert.match(describeEvent({ type: 'tool_use', tool_name: 'run_shell_command', parameters: { command: 'npm test' } })!, /run_shell_command npm test/);
});

test('secrets: API keys only reach their own vendor and are masked', () => {
  setProviderSecrets({ claude: 'sk-ant-1234567890', gemini: 'AIzaSyABCDEFG', codex: 'ignored' });
  assert.equal(providerEnv('claude').ANTHROPIC_API_KEY, 'sk-ant-1234567890');
  assert.equal(providerEnv('codex').ANTHROPIC_API_KEY, undefined);
  assert.equal(providerEnv('gemini').GEMINI_API_KEY, 'AIzaSyABCDEFG');
  assert.equal(hasProviderSecret('codex'), false);
  assert.equal(maskKey('sk-ant-1234567890'), 'sk-ant…7890');
  setProviderSecrets({});
  assert.deepEqual(providerEnv('claude'), {});
});

test('team: hiring by role counts names repeats distinctly', async () => {
  const { rolesWorkers } = await import('../../src/core/team.ts');
  const w = rolesWorkers(['developer', 'developer', 'developer', 'developer'], 'c', new Set());
  assert.equal(new Set(w.map((x) => x.name)).size, 4);
  assert.throws(() => rolesWorkers(['nope' as any], 'c', new Set()), /Unknown role/);
});

test('accounts: in-app sign-in URLs are limited to vendor auth hosts', async () => {
  const { isAuthUrl, installCommand } = await import('../../src/core/accounts.ts');
  assert.ok(isAuthUrl('https://auth.openai.com/oauth/authorize?x=1'));
  assert.ok(isAuthUrl('https://claude.ai/oauth/authorize?code=true'));
  assert.ok(!isAuthUrl('https://evil.example/claude.ai'));
  assert.ok(!isAuthUrl('http://claude.ai/'));
  assert.ok(installCommand('claude')!.argv.join(' ').includes('claude.ai/install'));
  assert.equal(installCommand('antigravity'), null);
});

test('agent catalog: ids are unique, generic CLIs have a headless command with a prompt slot', async () => {
  const { AGENT_CLIS } = await import('../../src/shared/agents.ts');
  assert.equal(new Set(AGENT_CLIS.map((a) => a.id)).size, AGENT_CLIS.length);
  for (const a of AGENT_CLIS.filter((x) => !x.builtin)) {
    assert.ok(a.headless, a.id);
    assert.ok(a.headless!.prompt === 'stdin' || a.headless!.args.includes('{prompt}'), a.id);
    assert.match(a.site, /^https:\/\//);
  }
});

test('secrets: owner arguments are split like a shell, account homes only reach their vendor', async () => {
  const { splitArgs, setAccountEnv, providerEnv } = await import('../../src/core/secrets.ts');
  assert.deepEqual(splitArgs('--model "gpt 5" --profile \'a b\' -v'), ['--model', 'gpt 5', '--profile', 'a b', '-v']);
  setAccountEnv('codex', { CODEX_HOME: '/x' });
  assert.equal(providerEnv('codex').CODEX_HOME, '/x');
  assert.equal(providerEnv('claude').CODEX_HOME, undefined);
  setAccountEnv('codex', {});
  assert.equal(providerEnv('codex').CODEX_HOME, undefined);
});
