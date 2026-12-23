import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTitle, record } from '../scripts/post-flights.mjs';
import { replaceBlock, skyMarkdown } from '../scripts/sky.mjs';

const issue = (number, login, title) => ({ number, title, user: { login } });

test('only exact launch titles are read', () => {
  assert.deepEqual(parseTitle('launch: 330 47'), { angle: 330, power: 47 });
  assert.deepEqual(parseTitle('launch: 12.5 100'), { angle: 12.5, power: 100 });
  for (const bad of [
    'launch: 330 47; rm -rf /', 'launch: $(id) 47', 'launch: 330 47\n', 'launch: 360 47', 'launch: 10 0',
    'launch: 10 101', 'launch: 10.3 50', 'launch: -30 47', 'launch:330 47', 'Launch: 330 47', 'launch: 1e2 5',
    'launch: 330 47 <img src=x>', 'launch: ３３０ 47',
  ]) assert.equal(parseTitle(bad), null, bad);
});

test('one entry per person, and only a better flight replaces it', () => {
  let { flights } = record([], [issue(1, 'ada', 'launch: 80 47')]);
  assert.equal(flights[0].worlds, 4);
  ({ flights } = record(flights, [issue(2, 'ada', 'launch: 10 47')]));
  assert.deepEqual([flights.length, flights[0].worlds, flights[0].issue], [1, 4, 1]);
  ({ flights } = record(flights, [issue(3, 'ada', 'launch: 330 47'), issue(4, 'bob', 'launch: 80 47')]));
  assert.deepEqual(flights.map((f) => [f.user, f.worlds]), [['ada', 6], ['bob', 4]]);
});

test('other issues are left alone and bad titles get a reply without an entry', () => {
  const { flights, replies } = record([], [
    issue(1, 'ada', 'A real bug report'),
    { ...issue(2, 'ada', 'launch: 80 47'), pull_request: {} },
    issue(3, 'ada', 'launch: please'),
    issue(4, 'bad|name](x)', 'launch: 80 47'),
  ]);
  assert.equal(flights.length, 0);
  assert.deepEqual(replies.map((r) => [r.number, r.reason]), [[3, 'not_planned']]);
  assert.ok(!replies[0].body.includes('please'));
});

test('the ranking is ordered and capped', () => {
  const issues = Array.from({ length: 14 }, (_, i) => issue(i + 1, `user${i}`, `launch: ${i * 7} 47`));
  const table = skyMarkdown(record([], issues).flights);
  assert.equal(table.match(/\| \[@/g).length, 10);
  const worlds = [...table.matchAll(/(\d) of 6/g)].map((m) => +m[1]);
  assert.deepEqual(worlds, [...worlds].sort((a, b) => b - a));
});

test('missing README markers stop the build', () => {
  assert.throws(() => replaceBlock('nothing', 'flights', ''), /missing the flights markers/);
});
