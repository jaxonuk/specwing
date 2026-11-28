// Export pilot metrics from a Specwing data directory without opening the app.
// Usage: node scripts/metrics-export.ts <data-dir> [out.json]
// Default data dir on Windows: %APPDATA%\Specwing\data
import path from 'node:path';
import os from 'node:os';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Coordinator } from '../src/core/coordinator.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.argv[2] ?? path.join(process.env.APPDATA ?? path.join(os.homedir(), '.config'), 'Specwing', 'data');
const c = new Coordinator({ dataDir, fixturesRoot: path.join(root, 'fixtures'), sampleTemplate: path.join(root, 'sample', 'storefront') });
const m = c.metrics();
const out = process.argv[3];
if (out) writeFileSync(out, JSON.stringify(m, null, 2));
console.log(JSON.stringify(m, null, 2));
c.store.close();
