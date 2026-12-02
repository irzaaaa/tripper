import { existsSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { worldwideCountries } from './countries.js';

const require = createRequire(import.meta.url);
const source = join(dirname(require.resolve('flag-icons/package.json')), 'flags', '4x3');
const destination = fileURLToPath(new URL('../dist/flags/', import.meta.url));

await mkdir(destination, { recursive: true });
await Promise.all(worldwideCountries.map(async ({ code }) => {
  const lower = code.toLowerCase();
  const flag = join(source, lower + '.svg');
  const svg = existsSync(flag) ? flag : join(source, 'xx.svg');
  await copyFile(svg, join(destination, code + '.svg'));
  if (process.platform !== 'win32') await copyFile(svg, join(destination, lower + '.svg'));
}));
