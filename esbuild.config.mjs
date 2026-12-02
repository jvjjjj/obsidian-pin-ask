import esbuild from 'esbuild';
import { builtinModules } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const prod = process.argv[2] === 'production';
const distDir = path.resolve('dist');

function readVaultOutFromEnvFile() {
  if (process.env.OBSIDIAN_PLUGIN_OUT) {
    return process.env.OBSIDIAN_PLUGIN_OUT;
  }
  const envPath = path.resolve('.env');
  if (!fs.existsSync(envPath)) return '';
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key === 'OBSIDIAN_PLUGIN_OUT') {
      return val;
    }
  }
  return '';
}

function syncArtifacts() {
  const filesToCopy = ['manifest.json', 'styles.css'];
  fs.mkdirSync(distDir, { recursive: true });
  for (const file of filesToCopy) {
    if (fs.existsSync(file)) {
      fs.copyFileSync(file, path.join(distDir, file));
    }
  }

  const vaultOutDir = readVaultOutFromEnvFile();
  if (!vaultOutDir) {
    console.log('[pin-ask] Built artifacts in dist/ (set OBSIDIAN_PLUGIN_OUT to auto-sync to a vault).');
    return;
  }

  try {
    fs.mkdirSync(vaultOutDir, { recursive: true });
    for (const file of ['main.js', 'manifest.json', 'styles.css']) {
      const srcPath = file === 'main.js' ? path.join(distDir, 'main.js') : path.resolve(file);
      if (fs.existsSync(srcPath)) {
        fs.copyFileSync(srcPath, path.join(vaultOutDir, file));
      }
    }
    console.log(`[pin-ask] Synced runtime files to: ${vaultOutDir}`);
  } catch (err) {
    console.warn(`[pin-ask] Failed to sync to vault dir (${vaultOutDir}):`, err);
  }
}

const syncPlugin = {
  name: 'sync-obsidian-plugin',
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length === 0) {
        syncArtifacts();
      }
    });
  },
};

const context = await esbuild.context({
  entryPoints: ['src/main.ts'],
  bundle: true,
  external: [
    'obsidian',
    'electron',
    '@codemirror/autocomplete',
    '@codemirror/collab',
    '@codemirror/commands',
    '@codemirror/language',
    '@codemirror/lint',
    '@codemirror/search',
    '@codemirror/state',
    '@codemirror/view',
    '@lezer/common',
    '@lezer/highlight',
    '@lezer/lr',
    ...builtinModules,
    ...builtinModules.map((m) => `node:${m}`),
  ],
  format: 'cjs',
  target: 'es2020',
  platform: 'node',
  logLevel: 'info',
  sourcemap: prod ? false : 'inline',
  treeShaking: true,
  minify: prod,
  outfile: path.join(distDir, 'main.js'),
  plugins: [syncPlugin],
});

if (prod) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
