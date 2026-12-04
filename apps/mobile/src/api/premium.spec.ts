import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canFilterLive, founderPrice, isQuotaError, LIMITS, planFor, PRICES, remaining, saving, total } from '../premium/plans';
import { CREDIT_PACKS, creditSaving, DIRECT_MESSAGE_COST, directIncluded, isNoCreditError } from '@kapara/config';

test('free plan: 30 reactions a day, then nothing left; Live never capped', () => {
  assert.equal(remaining(LIMITS.free, { like: 0, liveCall: 0 }, 'like'), 30);
  assert.equal(remaining(LIMITS.free, { like: 30, liveCall: 0 }, 'like'), 0);
  assert.ok(LIMITS.free.likesPerDay! > 20, 'free must get well over 20 actions (Avishay, 04/12)');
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
  assert.equal(total('plus', 3), 53.97);
  assert.equal(PRICES.plus[1], 23.99);
  assert.equal(PRICES.cercle[1], 44.99);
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

test('Hinge-style lengths: one week, one, three, six months, cheaper per month the longer', async () => {
  const { TERMS, termPrice, termMonthly, termSaving, WEEK_PRICES } = await import('../premium/plans');
  assert.deepEqual(TERMS, ['1w', '1m', '3m', '6m']);
  for (const p of ['plus', 'cercle'] as const) {
    assert.equal(termPrice(p, '1w'), WEEK_PRICES[p]);
    assert.equal(termMonthly(p, '1w'), null);
    assert.equal(termSaving(p, '1w'), 0);
    assert.equal(termSaving(p, '1m'), 0);
    assert.ok(termSaving(p, '6m') > termSaving(p, '3m') && termSaving(p, '3m') > 0);
    // A week is a trial: dearer per day than a month.
    assert.ok(termPrice(p, '1w') / 7 > termPrice(p, '1m') / 30);
  }
  assert.equal(termPrice('plus', '1m'), 23.99);
  assert.equal(termPrice('plus', '1w'), 9.99);
  // Founder price: half, rounded down to the cent (Avishay, 04/12).
  assert.equal(founderPrice(23.99), 11.99);
  assert.equal(founderPrice(9.99), 4.99);
  assert.equal(founderPrice(44.99), 22.49);
  assert.equal(termPrice('cercle', '3m'), 98.97);
});
