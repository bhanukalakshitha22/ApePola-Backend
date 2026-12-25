import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const root = resolve('src/modules');
const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((f) => join(root, f));
const parts = (f: string) => relative(root, f).split(sep);
const imports = files.flatMap((from) =>
  [...readFileSync(from, 'utf8').matchAll(/from '(\.[^']+)'/g)].map((m) => ({ from, to: resolve(dirname(from), m[1]) })).filter((i) => i.to.startsWith(root + sep)));
const between = imports.map((i) => ({ ...i, a: parts(i.from)[0], b: parts(i.to)[0] })).filter((i) => i.a !== i.b);

describe('Modular monolith', () => {
  it('uses only the agreed folders in every module', () => {
    const allowed = ['controllers', 'cron', 'dtos', 'enums', 'guards', 'models', 'pipelines', 'repository', 'services', 'validators'];
    const wrong = files.map(parts).filter((p) => (p.length === 2 ? !p[1].endsWith('.module.ts') : p.length !== 3 || !allowed.includes(p[1])));
    expect(wrong).toEqual([]);
  });
  it('never reaches into the private folders of another module', () => {
    const open = ['services', 'enums', 'guards', 'dtos'];
    const wrong = between.filter((i) => { const p = parts(i.to); return p.length === 2 ? !p[1].endsWith('.module.js') : !open.includes(p[1]); });
    expect(wrong.map((i) => `${parts(i.from).join('/')} -> ${parts(i.to).join('/')}`)).toEqual([]);
  });
  it('has no modules that depend on each other in a circle', () => {
    const uses = new Map<string, Set<string>>();
    for (const { a, b } of between) uses.set(a, (uses.get(a) ?? new Set()).add(b));
    const walk = (m: string, path: string[]): string[] | null => {
      if (path.includes(m)) return [...path, m];
      for (const n of uses.get(m) ?? []) { const c = walk(n, [...path, m]); if (c) return c; }
      return null;
    };
    for (const m of uses.keys()) expect(walk(m, [])).toBeNull();
  });
});
