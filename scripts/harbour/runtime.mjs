// This entry point loads the same TypeScript modules as the Eclipse player.
// Scope both hooks to repository-local TS. No install, build or disk cache.
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
registerHooks({
  resolve(name, context, next) {
    if (context.parentURL?.startsWith(root.href) && (name.startsWith('@/') || name.startsWith('.'))) {
      const base = name.startsWith('@/') ? new URL('src/' + name.slice(2), root)
                                          : new URL(name, context.parentURL);
      if (base.href.startsWith(root.href) && !/\.\w+$/.test(base.pathname)) {
        for (const tail of ['.ts', '/index.ts']) {
          const url = base.href + tail;
          if (existsSync(new URL(url))) return { url, shortCircuit: true };
        }
      }
    }
    return next(name, context);
  },
  load(url, context, next) {
    if (!url.startsWith(root.href) || !url.endsWith('.ts')) return next(url, context);
    const file = fileURLToPath(url);
    const source = stripTypeScriptTypes(readFileSync(file, 'utf8'), { mode: 'transform', sourceUrl: file });
    return { format: 'module', source, shortCircuit: true };
  },
});
