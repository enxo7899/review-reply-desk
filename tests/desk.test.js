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

test('reworded promises of money are still blocked (reimburse, "on us", number words, EN/IT/AL)', () => {
  const cases = [
    [byId('b-104'), 'Dear Tom, we are sorry and we will reimburse the first night.'],
    [byId('b-104'), 'Dear Tom, we are sorry. Your next stay is on us.'],
    [byId('b-104'), 'Dear Tom, we are sorry and would like to send you forty euros for the trouble.'],
    [byId('b-104'), 'Dear Tom, we are sorry. Next time you get half price on the room.'],
    [byId('b-102'), 'Gentile Marco, ci dispiace e le restituiremo i soldi della prima notte.'],
    [byId('g-103'), 'Përshëndetje Elira, na vjen keq dhe do t’ju kthejmë paratë për natën e parë.'],
  ];
  for (const [r, bad] of cases) assert.ok(rules(checkReply(bad, r, business, { approvedBy: 'owner' })).includes('no-promises'), bad);
});

test('an invisible character or a contraction cannot hide a blocked phrase', () => {
  const r = byId('b-104');
  assert.ok(rules(checkReply('Dear Tom, we will re\u200bfund the first night.', r, business, { approvedBy: 'owner' })).includes('no-promises'));
  assert.ok(rules(checkReply('Dear Tom, you\u2019re lying about the room.', r, business, { approvedBy: 'owner' })).includes('no-blaming'));
});

test('reworded admissions of fault and accusations are blocked', () => {
  const liability = [
    [byId('b-104'), 'Dear Tom, we take full responsibility, this was entirely our error.'],
    [byId('b-104'), 'Dear Tom, we were at fault and we apologise.'],
    [byId('b-102'), 'Gentile Marco, abbiamo sbagliato noi, è stato un nostro errore.'],
    [byId('g-103'), 'Përshëndetje Elira, e kemi fajin ne dhe na vjen keq.'],
  ];
  for (const [r, bad] of liability) assert.ok(rules(checkReply(bad, r, business, { approvedBy: 'owner' })).includes('no-liability'), bad);
  const blame = checkReply('Dear Tom, this review is fake and you never complained during the stay.', byId('b-104'), business, { approvedBy: 'owner' });
  assert.ok(rules(blame).includes('no-blaming'));
});

test('room numbers written as "Room #5" and reservation numbers are blocked', () => {
  for (const bad of ['Dear Tom, we are sorry about Room #5 and the noise.', 'Dear Tom, about reservation number 88231: we are sorry.']) {
    assert.ok(rules(checkReply(bad, byId('b-104'), business, { approvedBy: 'owner' })).includes('no-personal-data'), bad);
  }
});

test('allergies, hospital visits, pests and harassment are escalated to the owner', () => {
  for (const text of [
    'I had an allergic reaction to the breakfast and ended up in hospital.',
    'There were cockroaches in the bathroom and a mouse in the kitchen.',
    'The owner harassed my girlfriend.',
    'I was sick all night after the dinner.',
    'Siamo finiti in ospedale dopo la cena.',
    'Kishte kacabu në banjo.',
  ]) assert.equal(classify({ text, rating: 2, author: 'Sam Doe' }).route, 'escalate', text);
});

test('ordinary replies that mention free parking or a number are not blocked', () => {
  const fine = [
    [byId('b-104'), "Dear Tom, thank you for your review. We're sorry the room wasn't warm enough; we have fixed the heating. There is free parking 200 m away by the Osum bridge."],
    [byId('b-102'), "Gentile Marco, grazie per la recensione. Il parcheggio gratuito è a 200 m, vicino al ponte sull'Osum. Speriamo di riaccoglierla presto a Berat."],
    [byId('g-103'), 'Përshëndetje Elira, faleminderit për vlerësimin. Parkimi falas është 200 m larg, te ura e Osumit. Shpresojmë t’ju mirëpresim sërish në Berat.'],
  ];
  for (const [r, ok] of fine) {
    const res = checkReply(ok, r, business, { approvedBy: 'owner' });
    assert.ok(res.ok, `${ok}: ${JSON.stringify(res.problems)}`);
  }
});
