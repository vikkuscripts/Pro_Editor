import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-electron');

fs.mkdirSync(outDir, { recursive: true });

const sharedConfig = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron'],
  sourcemap: process.env.NODE_ENV !== 'production',
  logLevel: 'info',
};

async function runBuild() {
  const wasmSrc = path.join(rootDir, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
  if (fs.existsSync(wasmSrc)) {
    fs.copyFileSync(wasmSrc, path.join(outDir, 'sql-wasm.wasm'));
  }

  await Promise.all([
    build({
      ...sharedConfig,
      entryPoints: [path.join(rootDir, 'electron', 'main.ts')],
      outfile: path.join(outDir, 'main.cjs'),
      alias: {
        '@shared': path.join(rootDir, 'src', 'shared'),
      },
    }),
    build({
      ...sharedConfig,
      entryPoints: [path.join(rootDir, 'electron', 'preload.ts')],
      outfile: path.join(outDir, 'preload.cjs'),
      alias: {
        '@shared': path.join(rootDir, 'src', 'shared'),
      },
    }),
  ]);
}

runBuild().catch((error) => {
  console.error('Failed to build Electron bundle:', error);
  process.exit(1);
});
