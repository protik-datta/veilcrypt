import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = (await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8'))
  .replaceAll('import.meta.env', '({})');
const code = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext },
}).outputText;
const { encryptFile, filenameFromDisposition } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('download disposition preserves Unicode, semicolons and escaped quotes', () => {
  assert.equal(filenameFromDisposition("attachment; filename=fallback; filename*=UTF-8''%E0%A6%AC.txt", 'output'), 'ব.txt');
  assert.equal(filenameFromDisposition('attachment; filename="a;b.txt"', 'output'), 'a;b.txt');
  assert.equal(filenameFromDisposition('attachment; filename="a\\"b.txt"', 'output'), 'a"b.txt');
  assert.equal(filenameFromDisposition("attachment; filename*=UTF-8''%ZZ; filename=fallback", 'output'), 'fallback');
});

test('API failure messages distinguish authentication, size, overload and proxy errors', async () => {
  const original = globalThis.fetch;
  try {
    for (const [status, message] of [[401, /password/], [413, /limit/], [429, /Too many/], [503, /server/], [502, /server/]]) {
      globalThis.fetch = async () => new Response('<html>upstream error</html>', { status });
      await assert.rejects(encryptFile(new File(['synthetic'], 'fixture.txt'), 'test-only'),
        (error) => error.status === status && message.test(error.message) && !error.message.includes('<html>'));
    }
    globalThis.fetch = async () => { throw new TypeError('raw network diagnostics'); };
    await assert.rejects(encryptFile(new File([], 'fixture.txt'), 'test-only'), /Check your connection/);
  } finally { globalThis.fetch = original; }
});

test('caller cancellation and timeout abort pending requests', async () => {
  const originalFetch = globalThis.fetch;
  const originalTimeout = globalThis.setTimeout;
  globalThis.fetch = async (_url, options) => new Promise((_resolve, reject) => {
    if (options.signal.aborted) reject(new Error('aborted'));
    options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  });
  try {
    const abort = new AbortController();
    const pending = encryptFile(new File([], 'fixture.txt'), 'test-only', abort.signal);
    abort.abort();
    await assert.rejects(pending, /Request cancelled/);
    globalThis.setTimeout = (callback) => originalTimeout(callback, 1);
    await assert.rejects(encryptFile(new File([], 'fixture.txt'), 'test-only'), /timed out/);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = originalTimeout;
  }
});
