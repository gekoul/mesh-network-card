import typescript from '@rollup/plugin-typescript';
import resolve from '@rollup/plugin-node-resolve';
import json from '@rollup/plugin-json';
import replace from '@rollup/plugin-replace';
import terser from '@rollup/plugin-terser';
import { readdirSync, readFileSync } from 'fs';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));
/** Language packs (1.12): every translation but English, written next to the card for the browser that needs it. */
const languagePacks = () => ({
  name: 'language-packs',
  generateBundle() {
    const dir = './src/translations/';
    for (const f of readdirSync(dir)) if (f.endsWith('.json') && f !== 'en.json')
      this.emitFile({ type: 'asset', fileName: `mesh-network-card-${f}`, source: JSON.stringify(JSON.parse(readFileSync(dir + f, 'utf8'))) + '\n' });
  },
});
const dev = process.env.ROLLUP_WATCH;
export default {
  input: 'src/mesh-network-card.ts',
  output: { file: 'dist/mesh-network-card.js', format: 'es', sourcemap: false, inlineDynamicImports: true },
  plugins: [
    replace({ preventAssignment: true, values: { __VERSION__: JSON.stringify(pkg.version) } }),
    resolve(),
    json(),
    typescript({ outDir: 'dist', noEmit: false, declaration: false }),
    languagePacks(),
    !dev && terser({ format: { comments: false } }),
  ],
};
