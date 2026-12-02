import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../utils/db.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function membershipFixture(getDoc) {
  const calls = [];
  const telemetryErrors = [];
  let rejectTelemetry;
  const telemetry = new Promise((_, reject) => { rejectTelemetry = reject; });
  const firestore = {
    collection: (_, name) => name,
    doc: (_, ...path) => path.join('/'),
    addDoc: path => { calls.push(['addDoc', path]); return telemetry; },
    getDoc: path => { calls.push(['getDoc', path]); return getDoc(); },
    writeBatch: () => { throw new Error('an existing membership must not be written'); },
  };
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: name => name === 'firebase/firestore' ? firestore : name === '../firebase' ? { db: {} } : {},
    navigator: { userAgent: 'test' },
    console: { log() {}, error(...args) { telemetryErrors.push(args); } },
  });
  return { read: exports.getOrInitUserFamily, calls, rejectTelemetry, telemetryErrors };
}

test('existing family lookup does not wait for a pending diagnostic write', { timeout: 1000 }, async () => {
  const f = membershipFixture(async () => ({ exists: () => true, data: () => ({ familyId: 'verified-family' }) }));
  const result = f.read({ uid: 'synthetic-user', email: 'synthetic@example.test' });
  assert.deepEqual(f.calls, [['addDoc', 'system_logs'], ['getDoc', 'users/synthetic-user']]);
  assert.equal(await result, 'verified-family');
  f.rejectTelemetry(new Error('diagnostics unavailable'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.telemetryErrors.length, 1, 'diagnostic rejection is handled');
});

test('the verified family read is still awaited and its errors still propagate', { timeout: 1000 }, async () => {
  const expected = new Error('Firestore permission denied');
  let rejectMembership;
  const membership = new Promise((_, reject) => { rejectMembership = reject; });
  const f = membershipFixture(() => membership);
  let settled = false;
  const result = f.read({ uid: 'synthetic-user' }).finally(() => { settled = true; });
  assert.deepEqual(f.calls, [['addDoc', 'system_logs'], ['getDoc', 'users/synthetic-user']]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false, 'do not expose a family before the real read settles');
  rejectMembership(expected);
  await assert.rejects(result, error => error === expected);
});
