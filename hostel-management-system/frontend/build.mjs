// Bundles src/main.jsx -> dist/app.js (+ app.css) and copies index.html. Run: npm run build
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let esbuild;
try { esbuild = require('esbuild'); } catch { esbuild = require('/opt/npm-tools/node_modules/esbuild'); }

mkdirSync(join(here, 'dist'), { recursive: true });
await esbuild.build({
  entryPoints: [join(here, 'src/main.jsx')],
  bundle: true, minify: true, sourcemap: false,
  outfile: join(here, 'dist/app.js'),
  loader: { '.jsx': 'jsx' },
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  nodePaths: [join(here, '..', 'node_modules'), require('node:child_process').execSync('npm root -g').toString().trim()],
  logLevel: 'info',
});
copyFileSync(join(here, 'src/app.css'), join(here, 'dist/app.css'));
copyFileSync(join(here, 'index.html'), join(here, 'dist/index.html'));
