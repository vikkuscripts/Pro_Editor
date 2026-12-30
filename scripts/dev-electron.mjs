import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import waitOn from 'wait-on';

const require = createRequire(import.meta.url);
const electronPath = require('electron');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const devUrl = 'http://127.0.0.1:5173';

async function runElectronBuild() {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'build-electron.mjs')], {
      cwd: rootDir,
      stdio: 'inherit',
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Electron build failed with code ${code}`));
    });
  });
}

async function main() {
  await runElectronBuild();
  await waitOn({ resources: [devUrl], timeout: 30_000 });

  const env = { ...process.env, STUDIOFORGE_DEV_URL: devUrl };
  delete env.ELECTRON_RUN_AS_NODE;

  const child = spawn(electronPath, ['.'], {
    cwd: rootDir,
    stdio: 'inherit',
    env,
  });

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });

  process.on('SIGINT', () => {
    child.kill('SIGINT');
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
