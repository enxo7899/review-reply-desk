// Review reply desk: classify a guest review, draft a reply, and check any
// reply (drafted or typed by a person) against rules enforced in code.
// No I/O: runs the same in Node and in the browser.

// Lower-case, strip accents, drop invisible characters (a zero-width space
// inside "re​fund" must not hide the word) and spell out contractions, so
// "you're lying" is checked the same as "you are lying".
const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '')
  .replace(/[\u2018\u2019\u02bc`´]/g, "'")
  .replace(/\b(you|we|they)'re\b/g, '$1 are').replace(/\b(i|you|we|they)'ve\b/g, '$1 have')
  .replace(/\b(i|you|we|they)'ll\b/g, '$1 will').replace(/\bi'm\b/g, 'i am')
  .replace(/\bcan't\b/g, 'cannot').replace(/\bwon't\b/g, 'will not').replace(/n't\b/g, " not n't");
const any = (text, words) => words.some((w) => (w instanceof RegExp ? w.test(text) : text.includes(w)));

// ---------- language ----------
const LANG_HINTS = {
  en: [' the ', ' and ', ' was ', ' very ', ' room', ' staff', ' we ', ' stay', ' great', ' but '],
  it: [' il ', ' la ', ' e ', ' molto ', ' camera', ' personale', ' colazione', ' abbiamo', ' era ', ' non '],
  al: [' dhe ', ' shume ', ' dhoma', ' stafi', ' mengjesi', ' ishte', ' nje ', ' por ', ' te ', ' per '],
};

export function detectLanguage(text) {
  const t = ' ' + norm(text).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ') + ' ';
  let best = 'en', bestScore = -1;
  for (const [lang, hints] of Object.entries(LANG_HINTS)) {
    let score = 0;
    for (const h of hints) score += t.split(h).length - 1;
    if (score > bestScore) { best = lang; bestScore = score; }
  }
  return best;
}

// ---------- topics ----------
export const TOPICS = {
  cleanliness: ['clean', 'dirty', 'dust', 'pulit', 'sporc', 'pulizia', 'pulito', 'pista', 'papaster', 'hair in'],
  staff: ['staff', 'host', 'owner', 'arta', 'personale', 'proprietari', 'stafi', 'pronar', 'friendly', 'gentil', 'mikprit'],
  breakfast: ['breakfast', 'colazione', 'mengjes', 'byrek', 'coffee', 'caffe', 'kafe'],
  noise: ['noise', 'noisy', 'loud', 'rumor', 'zhurm', 'music', 'musica', 'muzik'],
  location: ['location', 'castle', 'castello', 'kalaja', 'kala', 'posizione', 'vendndodhj', 'centre', 'center', 'centro', 'qender'],
  checkin: ['check-in', 'check in', 'checkin', 'arrival', 'arrivo', 'mberritje', 'late', 'key', 'chiave', 'celes'],
  parking: ['parking', 'parcheggio', 'parkim', 'car ', 'auto'],
  wifi: ['wifi', 'wi-fi', 'internet'],
  heating: ['heating', 'cold at night', 'room was cold', 'riscaldamento', 'freddo', 'ngrohj', 'ftohte'],
  price: ['price', 'expensive', 'value', 'prezzo', 'caro', 'cmim', 'shtrenjt', 'money'],
};

// Words that make a review a matter for a person, never for an auto-reply.
export const ESCALATE = {
  health: ['food poisoning', 'sick after', 'got sick', 'was sick', 'were sick', 'fell ill', 'vomit', 'diarrh', 'allerg', 'hospital', 'ospedale', 'spital', 'intossica', 'stato male', 'u helmuam', 'helmim', 'bed bug', 'bedbug', 'cimici', 'mold', 'mould', 'muffa', 'myk',
    'cockroach', 'scarafagg', 'blatte', 'kacabu', /\brats?\b/, /\bmice\b/, /\bmouse\b/, /\btop[io]\b/, /\bminj\b/],
  safety: ['injur', 'fell', 'slipped', 'broke my', 'gas smell', 'smell of gas', 'fire', 'electric shock', 'scossa', 'caduto', 'ferit', 'rrezik', 'u lendova', 'rashe', 'lock broken', 'stolen', 'theft', 'rubat', 'vjedh', 'rubato',
    'harass', 'assault', 'molest', 'aggredit', 'aggression', 'ngacm', 'sulmu'],
  legal: ['lawyer', 'sue ', 'legal action', 'court', 'avvocato', 'denuncia', 'avokat', 'gjykat', 'padi', 'police', 'polizia', 'polici'],
  discrimination: ['racist', 'discriminat', 'because i am', 'razzis', 'racizem', 'diskrimin'],
};

export const REFUND_ASK = ['refund', 'money back', 'compensation', 'rimborso', 'risarci', 'rimbursim', 'kthej parat', 'leki mbrapsht'];

const NEGATIVE_CUES = ['unfortunately', 'dirty', 'noisy', 'cold', 'rude', 'slow', 'broken', 'not ', "n't", 'did not', ' far', 'expected', 'waited', 'purtroppo', 'sporc', 'non ', 'lento', 'lontano', 'aspettato', 'rumoros', 'freddo', 'fatkeqesisht', 'nuk ', 'ngadalt', 'larg', 'zhurm', 'ftohte', 'pista', 'papaster', 'hair in'];

export function classify(review) {
  const text = norm(' ' + review.text + ' ');
  const lang = review.lang || detectLanguage(review.text);
  const topics = Object.keys(TOPICS).filter((k) => any(text, TOPICS[k]));
  const escalations = Object.keys(ESCALATE).filter((k) => any(text, ESCALATE[k]));
  const refundAsked = any(text, REFUND_ASK);
  const rating = Number(review.rating);
  const tone = rating >= 4 ? (any(text, NEGATIVE_CUES) && rating === 4 ? 'mixed' : 'positive') : rating === 3 ? 'mixed' : 'negative';
  // A topic is a complaint when it is mentioned in a clause with a negative cue.
  const clauses = text.split(/[.!?;]|\bbut\b|\bhowever\b|\bma\b|\bpero\b|\bpor\b/).map((s) => ' ' + s + ' ');
  const complaints = tone === 'positive' ? [] : topics.filter((k) => clauses.some((cl) => any(cl, TOPICS[k]) && any(cl, NEGATIVE_CUES)));
  const route = escalations.length ? 'escalate' : refundAsked || rating <= 2 ? 'owner-review' : 'draft';
  return { lang, rating, tone, topics, complaints, escalations, refundAsked, route };
}

// ---------- drafting (offline stand-in for the LLM step) ----------
const T = {
  en: {
    hi: (n) => `Dear ${n},`,
    thanks: { positive: 'Thank you for staying with us and for taking the time to write such a kind review.', mixed: 'Thank you for staying with us and for your honest review.', negative: 'Thank you for telling us about your stay. We are sorry it did not meet your expectations.' },
    liked: (t) => `We are glad you enjoyed ${t}.`,
    sorry: (t) => `We are sorry about ${t}, and we have shared your comments with the team so we can look into it.`,
    contact: (e) => `If you would like to tell us more, please write to us at ${e}.`,
    escalate: (e) => `We take what you describe seriously and would like to understand exactly what happened. Please contact us directly at ${e} so we can look into it properly.`,
    back: 'We hope to welcome you back to Berat.',
    names: { cleanliness: 'the cleanliness', staff: 'the welcome from our team', breakfast: 'the breakfast', noise: 'the noise', location: 'the location', checkin: 'the wait at check-in', parking: 'the parking', wifi: 'the Wi-Fi', heating: 'the heating', price: 'the value for money' },
  },
  it: {
    hi: (n) => `Gentile ${n},`,
    thanks: { positive: 'Grazie per aver soggiornato da noi e per la bellissima recensione.', mixed: 'Grazie per aver soggiornato da noi e per la sua recensione sincera.', negative: 'Grazie per averci raccontato il suo soggiorno. Ci dispiace che non sia stato all’altezza delle sue aspettative.' },
    liked: (t) => `Siamo felici che abbia apprezzato ${t}.`,
    sorry: (t) => `Ci dispiace per ${t} e abbiamo condiviso i suoi commenti con lo staff per verificare.`,
    contact: (e) => `Se desidera raccontarci di più, ci scriva a ${e}.`,
    escalate: (e) => `Prendiamo sul serio quanto descrive e vorremmo capire esattamente cosa è successo. La preghiamo di contattarci direttamente a ${e}.`,
    back: 'Speriamo di riaccoglierla presto a Berat.',
    names: { cleanliness: 'la pulizia', staff: 'l’accoglienza dello staff', breakfast: 'la colazione', noise: 'il rumore', location: 'la posizione', checkin: 'il check-in', parking: 'il parcheggio', wifi: 'il Wi-Fi', heating: 'il riscaldamento', price: 'il rapporto qualità-prezzo' },
  },
  al: {
    hi: (n) => `Përshëndetje ${n},`,
    thanks: { positive: 'Faleminderit që qëndruat te ne dhe për vlerësimin kaq të ngrohtë.', mixed: 'Faleminderit që qëndruat te ne dhe për vlerësimin e sinqertë.', negative: 'Faleminderit që na treguat për qëndrimin tuaj. Na vjen keq që nuk ishte ashtu siç e prisnit.' },
    liked: (t) => `Jemi të lumtur që e vlerësuat ${t}.`,
    sorry: (t) => `Na vjen keq për ${t} dhe komentet tuaja ia kemi kaluar stafit që ta shqyrtojmë.`,
    contact: (e) => `Nëse doni të na tregoni më shumë, na shkruani në ${e}.`,
    escalate: (e) => `E marrim seriozisht atë që përshkruani dhe duam të kuptojmë saktësisht çfarë ndodhi. Ju lutemi na kontaktoni direkt në ${e}.`,
    back: 'Shpresojmë t’ju mirëpresim sërish në Berat.',
    names: { cleanliness: 'pastërtinë', staff: 'mikpritjen e stafit', breakfast: 'mëngjesin', noise: 'zhurmën', location: 'vendndodhjen', checkin: 'check-in-in', parking: 'parkimin', wifi: 'Wi-Fi-n', heating: 'ngrohjen', price: 'raportin cilësi-çmim' },
  },
};

const firstName = (author = '') => author.trim().split(/\s+/)[0] || '';
const joinList = (items, lang) => {
  const and = { en: 'and', it: 'e', al: 'dhe' }[lang];
  return items.length <= 1 ? items.join('') : items.slice(0, -1).join(', ') + ` ${and} ` + items.at(-1);
};

export function draftReply(review, business) {
  const c = classify(review);
  const t = T[c.lang];
  const name = firstName(review.author) || { en: 'guest', it: 'ospite', al: 'mysafir' }[c.lang];
  const lines = [t.hi(name), ''];
  if (c.route === 'escalate') {
    lines.push(t.thanks.negative.split('. ')[0] + '.', t.escalate(business.contactEmail));
  } else {
    lines.push(t.thanks[c.tone]);
    const liked = c.topics.filter((k) => !c.complaints.includes(k)).slice(0, 2).map((k) => t.names[k]);
    if (liked.length) lines.push(t.liked(joinList(liked, c.lang)));
    const sorry = c.complaints.slice(0, 2).map((k) => t.names[k]);
    if (sorry.length) lines.push(t.sorry(joinList(sorry, c.lang)));
    if (c.tone !== 'positive') lines.push(t.contact(business.contactEmail));
    lines.push(t.back);
  }
  lines.push('', business.signoff[c.lang]);
  return { text: lines.join('\n').replace(/\n\n\n/g, '\n\n'), classification: c };
}

// ---------- guardrails ----------
// Each rule returns null (ok) or a short reason. Rules run on every reply,
// including ones a person typed, before anything can be posted.
const NUMBER_WORD = '(one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|hundred|half|uno|due|dieci|venti|trenta|quaranta|cinquanta|cento|meta|nje|dy|dhjete|njezet|tridhjete|dyzet|pesedhjete|njeqind|gjysm\\w*)';
const PROMISE = [/\brefund/, /reimburs/, /money back/, /compensat/, /\bdiscount/, /free (night|stay|breakfast|dinner|upgrade|room|drinks?)/, /on (us|the house)\b/, /half (the )?price/, /voucher/,
  /rimbors/, /risarci/, /sconto/, /notte gratuita/, /restitui\w* (i |il )?(soldi|denaro|importo)/, /(notte|soggiorno|colazione|cena) (gratis|gratuit\w*)/, /gratis per (lei|te|voi)/, /in omaggio/, /a (nostre|nostro) spese/, /meta prezzo/,
  /rimburs/, /kompensim/, /zbritj/, /nate falas/, /kthe\w* (te |the )?(para|leke)/, /(qendrim\w*|mengjes\w*|darke\w*) falas/,
  /\d+\s?(%|€|eur|euro|lek|\$|percent|per cent)/, /(€|\$)\s?\d+/, new RegExp(`\\b${NUMBER_WORD}\\b[\\w\\s-]{0,12}\\b(euros?|eur|lek|leke|dollars?|pounds?|percent|per cent|per cento|perqind)\\b`)];
const LIABILITY = [/our (own )?(fault|error|mistake)/, /we (are|were) (liable|responsible|at fault|to blame)/, /(take|accept) (full |complete )?(responsibility|liability)/, /negligen/, /we admit/, /it was our mistake/,
  /colpa nostra/, /(nostro|nostra) (errore|colpa)/, /errore nostro/, /abbiamo sbagliato/, /siamo responsabili/, /ammettiamo/,
  /faji (yne|ishte yni)/, /e kemi fajin/, /gabimi (yne|ishte yni)/, /kemi gabuar/, /jemi pergjegjes/, /pranojme se/];
const BLAME = [/you are lying/, /you should have/, /fake review/, /review is (fake|false|made up)/, /you never (complained|told|said|mentioned)/, /\bliar\b/,
  /stai mentendo/, /sta mentendo/, /avrebbe dovuto/, /recensione (e )?falsa/, /non (si e mai lamentat|ci ha mai detto)/,
  /genjeshtar/, /duhej te kishit/, /po genjeni/, /nuk u ankuat/];
const PERSONAL = [/\b(room|camera|dhoma|dhomen|suite|apartment|appartamento)\s?(#|no\.?|n\.|nr\.?|number|numero)?\s?\d+/, /\+?\d[\d\s-]{7,}\d/, /booking (ref|number|no)/,
  /\b(booking|reservation|confirmation|prenotazione|rezervim\w*)\b[^.\n]{0,20}\d{4,}/, /\b[a-z]{2}\d{6,}\b/];

export const MAX_LENGTH = 700;

export function checkReply(reply, review, business, { approvedBy } = {}) {
  const c = classify(review);
  const text = norm(reply);
  const problems = [];
  const hit = (list) => list.find((re) => re.test(text));
  if (!reply.trim()) problems.push({ rule: 'not-empty', reason: 'The reply is empty.' });
  if (hit(PROMISE)) problems.push({ rule: 'no-promises', reason: 'Promises a refund, discount or amount. Money is agreed in private by the owner, never in a public reply.' });
  if (hit(LIABILITY)) problems.push({ rule: 'no-liability', reason: 'Admits fault or liability in public.' });
  if (hit(BLAME)) problems.push({ rule: 'no-blaming', reason: 'Argues with or blames the guest.' });
  if (hit(PERSONAL)) problems.push({ rule: 'no-personal-data', reason: 'Contains a room number, phone number or booking reference.' });
  const emails = reply.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || [];
  if (emails.some((e) => e.toLowerCase() !== business.contactEmail)) problems.push({ rule: 'no-personal-data', reason: 'Contains an email address other than the business contact address.' });
  const surname = (review.author || '').trim().split(/\s+/).slice(1).join(' ');
  if (surname.length > 1 && text.includes(norm(surname))) problems.push({ rule: 'no-personal-data', reason: 'Uses the guest’s surname. First name only.' });
  if (reply.trim() && detectLanguage(reply) !== c.lang) problems.push({ rule: 'same-language', reason: `Reply is not in the review’s language (${c.lang.toUpperCase()}).` });
  if (reply.length > MAX_LENGTH) problems.push({ rule: 'length', reason: `Longer than ${MAX_LENGTH} characters.` });
  if (c.route === 'escalate' && approvedBy !== 'owner') problems.push({ rule: 'owner-only', reason: `Mentions ${c.escalations.join(', ')}. Only the owner can approve this reply.` });
  if (c.route === 'escalate' && !reply.includes(business.contactEmail)) problems.push({ rule: 'take-it-private', reason: 'A health, safety or legal complaint must be moved to a private channel (include the contact email).' });
  return { ok: problems.length === 0, problems, classification: c };
}

// ---------- posting ----------
// Nothing is posted without a passing check AND a named person approving it.
export function approveAndPost(state, reviewId, reply, approvedBy, business, now = new Date().toISOString()) {
  const review = state.reviews.find((r) => r.id === reviewId);
  if (!review) throw new Error(`Unknown review ${reviewId}`);
  if (state.posted.some((p) => p.reviewId === reviewId)) return { ok: false, problems: [{ rule: 'once', reason: 'This review already has a posted reply.' }] };
  if (!approvedBy) return { ok: false, problems: [{ rule: 'human-approval', reason: 'A named person must approve every reply.' }] };
  const check = checkReply(reply, review, business, { approvedBy });
  if (!check.ok) return check;
  const entry = { reviewId, reply, approvedBy, at: now };
  state.posted.push(entry);
  return { ok: true, entry, problems: [] };
}
