# CarryCare

Photograph the papers a hospital sends you home with. CarryCare reads them, has you check each line against the photo, talks them through in English or Spanish, asks you to say the important parts back, and puts the next step on your phone's wallet card.

**Made for made-up patients.** It is a hackathon project, not a medical device. No clinician or qualified medical translator has reviewed it.

## Run it

You need [Node.js](https://nodejs.org) 24 or newer (the project is tested on 26). No accounts and no keys are needed.

```powershell
npm install
npm run demo
```

Open http://localhost:8787 and choose a sample paper. A phone on the same wifi can open the address the terminal prints.

While changing code, `npm run dev` runs the server and the web app together and reloads both.

## The one rule

**The reader copies. The person confirms. Ordinary code decides.**

1. **Check.** A reader copies the printed lines from the photo. Each line is highlighted on the photo, and the person confirms it, fixes it, or marks it "ask my nurse". A line the reader could not read cannot be confirmed until someone fills it in from the paper.
2. **Talk it through.** Code builds every spoken line from the confirmed lines, then asks up to three questions. Code grades each answer. When it cannot tell, it asks again; it never accepts an answer it is unsure of.
3. **Carry it.** Steps are scheduled in the patient's time zone, one buzz per clock time, never late. The card's code opens a read-only page for a caregiver.

An AI model may copy the paper, or turn a spoken answer it could not follow into plain facts. It never sees the right answer, never decides whether an answer is right, and never writes a word the voice says.

## Services, and what runs without them

| Service | With a key | Without one |
|---|---|---|
| Anthropic (Claude) | Claude copies the paper, and the built-in reader double-checks every number and name | The built-in reader (Tesseract) copies it alone |
| ElevenLabs | A natural voice and better listening | The browser's own voice and listening |
| WalletWallet | A real Apple or Google Wallet card that buzzes | A preview of the same card on screen |
| Cloudinary | Photos are cleaned, stored and cropped by Cloudinary | Photos are cleaned and kept on this server |
| Postgres (`DATABASE_URL`) | Render's database | A built-in database in `.data/` |

Copy `.env.example` to `.env`, paste the keys you have, and run `npm run check:keys`. [docs/SETUP.md](docs/SETUP.md) has every step, including putting it on Render.

**A real person's card says nothing about health.** Wallet services do not allow it. So the card names medicines only when the paper itself prints "Not a real patient", as both sample papers do. Any other card shows a day, a time and a link to the patient's own page.

## Checks

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript, everywhere |
| `npm run lint` | ESLint |
| `npm test` | 138 tests: the grader on hundreds of answers in both languages, the reader on both sample photos, the API from photo to card, reminders and time zones |
| `npm run eval` | Grades a held-back set of 160 answers and plants misreadings for the second reader, then writes `eval/results.json`, which the How it works page shows |
| `npm run build` | Builds the web app into `dist/` |

The latest `npm run eval`:

- Spoken answers: 0 of the 93 answers that must not be accepted were accepted as right. 41 of the 64 right answers were asked again instead of accepted, because the grader is cautious by design. With an Anthropic key, answers the code cannot follow are turned into facts by Claude, and the same code decides.
- Misreadings: 18 of 18 planted misreadings were caught by the second reader, with no false alarms on 20 clean lines.

[eval/README.md](eval/README.md) explains how the answers were written and the limits of these numbers.

## Where things are

| Folder | |
|---|---|
| `shared/` | Types, the card, and `teachback/`: the questions, the spoken lines and the grader. Pure functions, used by the server and the tests |
| `server/` | The API (Hono), the plan's life from photo to deletion, reminders, and one folder per outside service, each with a version that needs no key |
| `web/` | The React app: start, check, talk, carry, the phone camera page, the patient and caregiver pages, and How it works |
| `demo/` | The sample photos, printable papers and labels (`demo/print`), and the code that drew them |
| `eval/` | The answer sets and the evaluation |
| `docs/` | The build contract, setup, the demo script, judges' questions and the submission text |

[docs/CONTRACT.md](docs/CONTRACT.md) is the detailed behaviour, and [docs/DEMO.md](docs/DEMO.md) is a three-minute demo script.

## Privacy

Only a first name is kept. Location data is stripped from photos. The caregiver never sees the photo, and the lock screen never names a medicine. Owner tokens are stored hashed. Plans are deleted after 30 days, and "Delete everything" does it at once. Logs never contain names, medicines, answers or tokens.
