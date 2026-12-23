import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('the profile page leads into the library, and its pictures exist', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes('<a href="https://helios337.github.io/Helios337/">'));
  const pictures = [...readme.matchAll(/src(?:set)?="([^"]+)"/g)].map(([, path]) => path);
  assert.deepEqual(pictures, ['assets/library-phone.webp', 'assets/library.webp']);
  for (const path of pictures) await access(new URL(`../${path}`, import.meta.url));
});
