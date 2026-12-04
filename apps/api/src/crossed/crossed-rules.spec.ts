import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, RULES, crossedVisible, lockCrossed, planFor } from '@kapara/config';
import { coarsen, crossedTimes } from '@kapara/shared';

test('the device rounds to ~110 m before sending', () => {
  assert.deepEqual(coarsen({ lat: 48.856614, lng: 2.352219 }), { lat: 48.857, lng: 2.352 });
});
test('crossings are never counted precisely', () => {
  assert.equal(crossedTimes(1), 'once');
  assert.equal(crossedTimes(7), 'several');
});
test('privacy rules stay strict', () => {
  assert.ok(RULES.crossedRadiusMeters >= 250);
  assert.ok(RULES.locationPrecisionMeters >= 100);
  assert.ok(RULES.crossedDisplayDelayHours >= 1);
  assert.ok(RULES.crossedSensitiveZoneMeters > RULES.crossedRadiusMeters);
});

test('Croisés per plan: 5 latest free, 10 with Plus, everyone with Cercle', () => {
  assert.equal(LIMITS.free.crossedVisible, 5);
  assert.equal(LIMITS.plus.crossedVisible, 10);
  assert.equal(LIMITS.cercle.crossedVisible, null);
  assert.equal(crossedVisible('free', true), null);
  assert.equal(planFor('crossed', 'free'), 'plus');
  assert.equal(planFor('crossed', 'plus'), 'cercle');
});
test('locked crossings never reveal who they are', () => {
  const items = Array.from({ length: 5 }, (_, i) => ({ userId: `u${i}`, firstName: `P${i}`, age: 30, photoUrl: `x${i}`, isDemo: false, verified: false, times: 'once' as const }));
  const out = lockCrossed(items, 3);
  assert.equal(out.length, 5);
  assert.deepEqual(out.slice(0, 3), items.slice(0, 3));
  for (const it of out.slice(3)) {
    assert.equal(it.locked, true);
    assert.equal(it.firstName, '');
    assert.equal(it.photoUrl, null);
    assert.ok(it.userId.startsWith('locked-'));
  }
  assert.equal(lockCrossed(items, null).length, 5);
});
