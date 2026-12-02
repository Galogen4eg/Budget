import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('startup keeps the spreadsheet engine behind the shared async parser', () => {
  const app = read('App.tsx');
  assert.doesNotMatch(app, /from\s+['"][^'"]*alfaParser['"]/);
  assert.match(app, /async \(\.\.\.args\) => \(await import\('\.\/utils\/alfaParser'\)\)\.parseAlfaStatement\(\.\.\.args\)/);
  assert.match(read('utils/alfaParser.ts'), /from\s+['"]xlsx['"]/);
  assert.match(app, /await parseAlfaStatement\(file,/);
  assert.match(app, /confirmAlfaFile\(\s*originalDigest,\s*async\(\)=> \(await parseAlfaStatement\(/);
});
