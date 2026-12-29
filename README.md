# Reply to every review, safely: an AI review-reply desk

[![tests](https://github.com/enxo7899/review-reply-desk/actions/workflows/pages.yml/badge.svg)](https://github.com/enxo7899/review-reply-desk/actions/workflows/pages.yml) [![live demo](https://img.shields.io/badge/live_demo-open-a8461f)](https://enxo7899.github.io/review-reply-desk/) [![licence: MIT](https://img.shields.io/badge/licence-MIT-555)](LICENSE)

Small hotels and restaurants know they should answer every Google and Booking.com review, but it takes time, and one badly worded public reply (a promised refund, an admission of fault, a guest's room number) can cost more than the review itself. This desk drafts a reply to each review in the guest's language, and code (not the prompt) blocks anything that must never be posted publicly.

**▶ Live demo: https://enxo7899.github.io/review-reply-desk/** (pick Tom's 2-star review, press "Promise a refund" and watch the post button lock)

![Review reply desk: inbox, classified review, draft reply and checks](docs/overview.png)

> Live demo by EmSoft: Bujtina Osumi is a fictional 8-room guesthouse in Berat. All reviews are written for the demo.

## What it does

| Capability | Detail |
|---|---|
| Drafts in the guest's language | English, Italian and Albanian, detected from the review |
| Thanks for what they liked, apologises for what they didn't | Mixed reviews are split clause by clause, so "great breakfast but noisy room" gets thanks for the breakfast and an apology for the noise |
| Sends serious complaints to a person | Food poisoning, allergic reactions, hospital visits, pests, injuries, theft, harassment, mould, lawyers and discrimination are escalated, and only the owner can approve the reply |
| Refund requests and 1–2 star reviews go to the owner | The draft is ready, but the owner decides |
| Nothing is posted without a named person approving it | Every post is logged with who approved it and when |
| Checks replies typed by people too | The same rules run on an edited or hand-written reply |

## Guardrails

| Risk | Protection (in `src/desk.js`, tested in `tests/desk.test.js`) |
|---|---|
| Promising money in public ("we'll refund the first night", "20% off", "€40 back", and reworded: "we'll reimburse you", "your next stay is on us", "forty euros", "half price") | `no-promises`: blocked in EN/IT/AL |
| Admitting fault or liability ("it was our fault", "we take full responsibility", "abbiamo sbagliato", "e kemi fajin") | `no-liability`: blocked |
| Arguing with the guest ("you should have told us", "fake review") | `no-blaming`: blocked |
| Leaking personal data (room numbers, phone numbers, booking refs, the guest's surname, private emails) | `no-personal-data`: blocked |
| Replying in the wrong language | `same-language`: blocked |
| Staff answering a health, safety or legal complaint | `owner-only` and `take-it-private`: owner approval and a private contact address required |
| Posting twice, or posting without approval | `once` and `human-approval`: blocked |
| Hiding a blocked word (a zero-width space inside "refund", "you're" instead of "you are", curly apostrophes) | Text is normalised before every check, and a test proves each trick is caught |

<p>
<img src="docs/refund-blocked.png" width="32%" alt="A promised refund and a room number blocked by code">
<img src="docs/escalated.png" width="32%" alt="A food-poisoning review escalated to the owner">
<img src="docs/posted.png" width="32%" alt="Posted replies with who approved them">
</p>

## Run it

```bash
npm test          # 21 tests of the business rules
npm run dev       # serves the demo on http://localhost:5173
node scripts/screenshots.mjs   # regenerates docs/*.png (needs Playwright), fails on console errors
```

The drafting step in this repo is a deterministic, offline stand-in that returns the same shape an LLM step would (`{ text, classification }`). In a real deployment the draft comes from Claude or OpenAI, and the guardrails in `checkReply` run on its output exactly as they do here.

## Adapt it to your business

- `data/business.json`: name, contact email, sign-off in each language, facts the reply may mention.
- `src/desk.js`: topic words (`TOPICS`), what gets escalated (`ESCALATE`) and the guardrail patterns. A restaurant adds "allergy" to health escalations; a clinic adds "diagnosis" and patient-data rules.

---
Built by **[EmSoft](https://github.com/enxo7899)**: AI assistants and automations for small businesses, with the safety rules written in code. Get in touch through my Fiverr or Upwork profile.
