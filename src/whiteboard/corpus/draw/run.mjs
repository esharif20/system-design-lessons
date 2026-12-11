import { draw, intent } from './driver.mjs';
import fs from 'node:fs';
import path from 'node:path';
const [file, ...only] = process.argv.slice(2);
const { specs } = await import(path.resolve(file));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIR = (s) => s.split('.').pop();
for (const spec of specs.filter((s) => !only.length || only.includes(s.id))) {
  const out = path.join(ROOT, DIR(spec.scenario));
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const t = Date.now();
      const { ids, errors, warnings } = await draw(spec, out);
      fs.writeFileSync(path.join(out, spec.id + '.intent.json'), JSON.stringify(intent(spec, ids), null, 2) + '\n');
      console.log('OK', spec.id, ((Date.now() - t) / 1000).toFixed(0) + 's', errors.length ? 'pageerrors: ' + errors.join(' / ') : '', warnings.join('; '));
      break;
    } catch (e) { console.log('FAIL', spec.id, 'attempt', attempt, e.message.split('\n')[0]); }
  }
}
