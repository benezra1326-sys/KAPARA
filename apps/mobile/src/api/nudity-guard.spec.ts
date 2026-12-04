import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GuardTracker, judge } from '../live/guard/verdict';

const frame = (porn: number, sexy = 0, hentai = 0) => [
  { className: 'Porn', probability: porn },
  { className: 'Sexy', probability: sexy },
  { className: 'Hentai', probability: hentai },
  { className: 'Neutral', probability: Math.max(0, 1 - porn - sexy - hentai) },
];

test('judge: neutre, suggestif, explicite', () => {
  assert.equal(judge(frame(0.02, 0.1)), 'ok');
  assert.equal(judge(frame(0.1, 0.8)), 'suggestive');
  assert.equal(judge(frame(0.4, 0.55)), 'suggestive');
  assert.equal(judge(frame(0.5, 0, 0.15)), 'explicit');
  assert.equal(judge(frame(0.7)), 'explicit');
});

test('une image explicite masque tout de suite, sans encore sanctionner', () => {
  const g = new GuardTracker();
  const s = g.push(frame(0.65));
  assert.equal(s.verdict, 'explicit');
  assert.equal(s.confirmed, false);
});

test('deux images explicites de suite confirment, et ça reste confirmé', () => {
  const g = new GuardTracker();
  g.push(frame(0.65));
  assert.equal(g.push(frame(0.7)).confirmed, true);
  const after = g.push(frame(0.01));
  assert.equal(after.confirmed, true);
  assert.equal(after.verdict, 'explicit');
});

test('une seule image très nette confirme', () => {
  assert.equal(new GuardTracker().push(frame(0.9)).confirmed, true);
});

test('le flou ne se lève qu’après deux images propres', () => {
  const g = new GuardTracker();
  assert.equal(g.push(frame(0.62)).verdict, 'explicit');
  assert.equal(g.push(frame(0.05)).verdict, 'explicit');
  assert.equal(g.push(frame(0.05)).verdict, 'ok');
  assert.equal(g.confirmed, false);
});

test('une fausse alerte isolée ne sanctionne pas', () => {
  const g = new GuardTracker();
  g.push(frame(0.62));
  g.push(frame(0.05));
  assert.equal(g.push(frame(0.63)).confirmed, false);
});
