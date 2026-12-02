import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canFilterLive, isQuotaError, LIMITS, planFor, PRICES, remaining, saving, total } from '../premium/plans';
import { CREDIT_PACKS, creditSaving, DIRECT_MESSAGE_COST, directIncluded, isNoCreditError } from '@kapara/config';

test('free plan: 20 reactions a day, then nothing left; Live never capped', () => {
  assert.equal(remaining(LIMITS.free, { like: 0, liveCall: 0 }, 'like'), 20);
  assert.equal(remaining(LIMITS.free, { like: 25, liveCall: 0 }, 'like'), 0);
  assert.equal(remaining(LIMITS.free, { like: 0, liveCall: 99 }, 'liveCall'), null);
});

test('Live gender and city: paid plans only, the same for everyone', () => {
  assert.equal(canFilterLive('free'), false);
  assert.equal(canFilterLive('plus'), true);
  assert.equal(canFilterLive('free', true), true);
  assert.equal(planFor('liveFilters', 'free'), 'plus');
});

test('Cercle is unlimited for reactions and Live', () => {
  assert.equal(remaining(LIMITS.cercle, { like: 500, liveCall: 500 }, 'like'), null);
  assert.equal(remaining(LIMITS.cercle, { like: 500, liveCall: 500 }, 'liveCall'), null);
});

test('each plan gives strictly more than the one below', () => {
  assert.ok(LIMITS.plus.picksPerDay > LIMITS.free.picksPerDay && LIMITS.cercle.picksPerDay > LIMITS.plus.picksPerDay);
  assert.ok(LIMITS.plus.likesPerDay! > LIMITS.free.likesPerDay!);
  assert.equal(LIMITS.free.seeLikes, false);
});

test('the paywall suggests the cheapest plan that answers the need', () => {
  assert.equal(planFor('like', 'free'), 'plus');
  assert.equal(planFor('seeLikes', 'free'), 'plus');
  assert.equal(planFor('discreet', 'free'), 'cercle');
  assert.equal(planFor('like', 'plus'), 'cercle');
});

test('prices: longer commitments cost less per month', () => {
  assert.equal(total('plus', 3), 31.47);
  assert.equal(PRICES.plus[1], 12.99);
  assert.equal(PRICES.cercle[1], 24.99);
  assert.equal(saving('plus', 1), 0);
  assert.ok(saving('cercle', 6) > saving('cercle', 3));
});

test('quota errors from the database are recognised', () => {
  assert.ok(isQuotaError(new Error('quota_exceeded')));
  assert.ok(!isQuotaError(new Error('network')));
});

test('direct messages: included in Plus and Cercle, one credit on the free plan', () => {
  assert.equal(directIncluded('free'), false);
  assert.equal(directIncluded('free', true), true);
  assert.equal(directIncluded('plus'), true);
  assert.equal(directIncluded('cercle'), true);
  assert.equal(DIRECT_MESSAGE_COST, 1);
  assert.equal(planFor('directMessages', 'free'), 'plus');
});

test('credit packs: same sizes as the database, bigger packs cost less per credit', () => {
  assert.deepEqual(CREDIT_PACKS.map((p) => p.credits), [5, 15, 40]);
  assert.equal(creditSaving(CREDIT_PACKS[0]!), 0);
  assert.ok(creditSaving(CREDIT_PACKS[1]!) > 0);
  assert.ok(creditSaving(CREDIT_PACKS[2]!) > creditSaving(CREDIT_PACKS[1]!));
  assert.equal(isNoCreditError(new Error('credits_required')), true);
  assert.equal(isNoCreditError(new Error('wait_for_reply')), false);
});
