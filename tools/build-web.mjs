// Junta o cliente TypeScript num único game.js (formato clássico, sem módulos) para funcionar
// tanto no navegador quanto no WebView do APK via file://.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'build', 'web');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [join(root, 'src/client/main.ts')],
  bundle: true,
  format: 'iife',
  // es2015: WebView antigo (Android 8/9 sem atualização do WebView, Chrome 66) não entende ?? nem ?.
  target: ['es2015'],
  outfile: join(out, 'game.js'),
  logLevel: 'info',
});

for (const file of ['index.html', 'style.css']) {
  cpSync(join(root, 'src/client', file), join(out, file));
}

console.log('Cliente web gerado em build/web');
