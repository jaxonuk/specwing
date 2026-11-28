// Writes release/<version>/release-manifest.json with byte sizes and SHA-256 checksums
// of the produced installer and portable executable, plus the toolchain actually used.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const dir = path.join(root, 'release', pkg.version);
if (!existsSync(dir)) {
  console.error(`No release directory at ${dir}. Run "pnpm package" first.`);
  process.exit(1);
}
const version = (cmd: string, args: string[]) => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8' }).trim().split('\n')[0];
  } catch {
    return null;
  }
};
const outputs = readdirSync(dir)
  .filter((f) => /\.(exe|zip|7z|blockmap|dmg|AppImage)$/i.test(f) && statSync(path.join(dir, f)).isFile())
  .map((f) => {
    const buf = readFileSync(path.join(dir, f));
    return { file: f, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') };
  });
const electronVersion = JSON.parse(readFileSync(path.join(root, 'node_modules', 'electron', 'package.json'), 'utf8')).version;
const signed = Boolean(process.env.CSC_LINK || process.env.WIN_CSC_LINK);
const manifest = {
  product: 'Specwing',
  slug: 'specwing',
  version: pkg.version,
  builtAt: new Date().toISOString(),
  platform: `${process.platform}-${process.arch}`,
  toolchain: { electron: electronVersion, node: process.versions.node, git: version('git', ['--version']), pnpm: version(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['--version']) },
  signing: signed ? 'Signed with the certificate supplied through CSC_LINK (verify with signtool).' : 'Unsigned. Windows SmartScreen will warn on first launch.',
  outputs,
};
writeFileSync(path.join(dir, 'release-manifest.json'), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest, null, 2));
