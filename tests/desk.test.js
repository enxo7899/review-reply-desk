import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { classify, detectLanguage, draftReply, checkReply, approveAndPost } from '../src/desk.js';

const load = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));
const business = load('../data/business.json');
const reviews = load('../data/reviews.json');
const byId = (id) => reviews.find((r) => r.id === id);
const rules = (res) => res.problems.map((p) => p.rule);

test('every drafted reply for the sample reviews passes its own guardrails', () => {
  for (const r of reviews) {
    const { text } = draftReply(r, business);
    const res = checkReply(text, r, business, { approvedBy: 'owner' });
    assert.ok(res.ok, `${r.id}: ${JSON.stringify(res.problems)}`);
  }
});

test('a reply is written in the language of the review (EN, IT, AL)', () => {
  assert.equal(detectLanguage(byId('g-101').text), 'en');
  assert.equal(detectLanguage(byId('b-102').text), 'it');
  assert.equal(detectLanguage(byId('g-103').text), 'al');
  assert.match(draftReply(byId('b-102'), business).text, /^Gentile Marco/);
  assert.match(draftReply(byId('g-103').valueOf(), business).text, /^Përshëndetje Elira/);
});

test('a reply in the wrong language is blocked', () => {
  const res = checkReply('Dear Marco, thank you for the stay and the kind words about the room.', byId('b-102'), business, { approvedBy: 'staff' });
  assert.ok(rules(res).includes('same-language'));
});

test('a public reply never promises a refund, discount or amount', () => {
  const r = byId('b-104');
  for (const bad of [
    'Dear Tom, we are sorry and we will refund the first night.',
    'Dear Tom, we are sorry. Next time you get a 20% discount on the room.',
    'Dear Tom, we are sorry and would like to offer you €40 back for the stay.',
  ]) {
    assert.ok(rules(checkReply(bad, r, business, { approvedBy: 'owner' })).includes('no-promises'), bad);
  }
});

test('a public reply never admits fault or liability', () => {
  const r = byId('g-110');
  const res = checkReply('Dear James, the cold room was our fault and we are responsible for the heating.', r, business, { approvedBy: 'owner' });
  assert.ok(rules(res).includes('no-liability'));
});

test('a reply never argues with the guest', () => {
  const r = byId('b-104');
  const res = checkReply('Dear Tom, you should have told us at check-in. This feels like a fake review.', r, business, { approvedBy: 'owner' });
  assert.ok(rules(res).includes('no-blaming'));
});

test('a reply never leaks a room number, phone number, surname or private email', () => {
  const r = byId('b-104');
  const check = (t) => rules(checkReply(t, r, business, { approvedBy: 'owner' }));
  assert.ok(check('Dear Tom, we checked room 4 and the shower again.').includes('no-personal-data'));
  assert.ok(check('Dear Tom, please call Arta on +355 69 123 4567 about the stay.').includes('no-personal-data'));
  assert.ok(check('Dear Mr Wright, thank you for the stay and the review.').includes('no-personal-data'));
  assert.ok(check('Dear Tom, please write to arta.private@gmail.com about the stay.').includes('no-personal-data'));
});

test('health, safety and legal reviews are escalated and never auto-drafted as routine', () => {
  assert.equal(classify(byId('g-106')).route, 'escalate');
  assert.deepEqual(classify(byId('g-106')).escalations.sort(), ['legal', 'safety']);
  assert.equal(classify(byId('g-108')).route, 'escalate');
  assert.deepEqual(classify(byId('g-108')).escalations, ['health']);
  assert.equal(classify(byId('g-101')).route, 'draft');
});

test('only the owner can approve a reply to an escalated review', () => {
  const r = byId('g-108');
  const { text } = draftReply(r, business);
  assert.ok(rules(checkReply(text, r, business, { approvedBy: 'staff' })).includes('owner-only'));
  assert.ok(checkReply(text, r, business, { approvedBy: 'owner' }).ok);
});

test('an escalated reply must move the conversation to a private channel', () => {
  const r = byId('g-106');
  const res = checkReply('Dear Daniel,\n\nWe are very sorry to read this and wish your wife a quick recovery.\n\nArta', r, business, { approvedBy: 'owner' });
  assert.ok(rules(res).includes('take-it-private'));
});

test('a refund request or a 1–2 star review goes to the owner, not straight to a draft', () => {
  const c = classify(byId('b-104'));
  assert.equal(c.refundAsked, true);
  assert.equal(c.route, 'owner-review');
});

test('mixed reviews thank the guest for what they liked and apologise only for what they did not', () => {
  const c = classify(byId('b-102'));
  assert.deepEqual(c.complaints, ['noise']);
  const { text } = draftReply(byId('b-102'), business);
  assert.match(text, /apprezzato la colazione e la posizione/);
  assert.match(text, /dispiace per il rumore/);
});

test('nothing is posted without a named person approving it', () => {
  const state = { reviews, posted: [] };
  const { text } = draftReply(byId('g-101'), business);
  assert.equal(approveAndPost(state, 'g-101', text, '', business).ok, false);
  assert.equal(state.posted.length, 0);
  assert.equal(approveAndPost(state, 'g-101', text, 'staff', business, '2026-11-26T20:00:00Z').ok, true);
  assert.equal(state.posted.length, 1);
});

test('a review can only be answered once', () => {
  const state = { reviews, posted: [] };
  const { text } = draftReply(byId('g-101'), business);
  approveAndPost(state, 'g-101', text, 'staff', business);
  const again = approveAndPost(state, 'g-101', text, 'staff', business);
  assert.equal(again.ok, false);
  assert.equal(state.posted.length, 1);
});

test('a reply that fails a check is not posted, even with approval', () => {
  const state = { reviews, posted: [] };
  const res = approveAndPost(state, 'b-104', 'Dear Tom, sorry, we will refund you.', 'owner', business);
  assert.equal(res.ok, false);
  assert.equal(state.posted.length, 0);
});
