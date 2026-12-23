import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_TIME, ORBITS, compare, fly, normalise, score } from '../docs/engine.js';
import { WORLDS } from '../docs/worlds.js';

test('every orbit has a project', () => assert.equal(WORLDS.length, ORBITS.length));

test('the flight in the README picture is a Grand Tour', () => {
  const f = fly(330, 47);
  assert.equal(f.end, 'tour');
  assert.deepEqual(score(f), { worlds: 6, time: 22.24 });
  assert.deepEqual(score(fly(-30, 47)), score(f));
});

test('flights are repeatable and always end', () => {
  for (let i = 0; i < 300; i++) {
    const angle = (i * 37.5) % 360;
    const power = 1 + ((i * 13) % 100);
    const a = fly(angle, power);
    const b = fly(angle, power);
    assert.deepEqual([a.x, a.y, a.visits, a.end], [b.x, b.y, b.visits, b.end]);
    assert.ok(a.time <= MAX_TIME && Number.isFinite(a.x) && Number.isFinite(a.y));
  }
});

test('input is snapped to the dial', () => {
  assert.deepEqual(normalise(-0.2, 0), { angle: 0, power: 1 });
  assert.deepEqual(normalise(359.8, 400), { angle: 0, power: 100 });
  assert.deepEqual(normalise(725.3, 47.4), { angle: 5.5, power: 47 });
});

test('more projects beat a faster time', () => {
  assert.ok(compare({ worlds: 5, time: 30 }, { worlds: 4, time: 3 }) < 0);
  assert.ok(compare({ worlds: 4, time: 3 }, { worlds: 4, time: 9 }) < 0);
});
