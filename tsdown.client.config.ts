/**
 * Reference build config for the browser half, matching the DSH client module
 * system contract (same shape as deepseek-harness' packages/client/tsdown.client.ts):
 *
 * - CJS closure factory: window.__ModuleLoader__.load({ id, factory: (require) => {...} })
 * - externals resolve through the injected require (client platform seed table)
 * - single-file entry (no dynamic chunks), sourcemap for browser diagnostics
 *
 * `scripts/build.mjs` produces the same output without tsdown, so this file
 * is only needed if you want to rebuild with the official toolchain:
 *
 *   pnpm add -D tsdown && pnpm exec tsdown --config tsdown.client.config.ts
 */
import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsdown';

/** The module id must equal the package name: the host registers boot rows by manifest name. */
const ID = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { name: string }).name;

/** Client platform seed table (baseline externals). */
const BASELINE_EXTERNALS = ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', '@deepseek-ai/cordis'];

const isBaseline = (specifier: string): boolean =>
  BASELINE_EXTERNALS.some((name) => specifier === name || specifier.startsWith(`${name}/`));

export default defineConfig({
  name: `${ID}/client`,
  entry: { client: 'src/client/index.ts' },
  outDir: 'lib',
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  dts: false,
  clean: false,
  sourcemap: true,
  deps: {
    neverBundle: isBaseline,
    alwaysBundle: (specifier: string) => !isBaseline(specifier),
  },
  outputOptions: {
    entryFileNames: 'client.js',
    banner: (chunk) =>
      `window.__ModuleLoader__.load({ id: ${JSON.stringify(ID)},${chunk.isEntry ? '' : ` chunk: ${JSON.stringify(chunk.fileName)},`} factory: (require) => {`,
    intro: 'var module = { exports: {} }; var exports = module.exports;',
    footer: 'return module.exports; } });',
  },
});
