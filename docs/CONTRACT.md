# CarryCare build contract

Types live in [shared/types.ts](../shared/types.ts). Service interfaces live in [server/ports.ts](../server/ports.ts). This file covers behaviour. If code and this file disagree, fix whichever is wrong and say so.

## The one rule

**The reader copies. The person confirms. Ordinary code decides.**

- A model may read a photo, or turn a spoken answer into plain facts. It never decides whether an answer is right, never writes a line the voice says, and never sees the correct answer.
- Nothing is spoken, scheduled or put on a card until a person confirmed it against the photo.
- When something is unclear, say so and ask. Never guess, never fill a gap, never say something is safe.

## Everything runs without a key

Each service has a live version and one that needs no account. The app must work start to finish with an empty environment. No canned results anywhere: the sample papers go through the same reader as any other photo. The screen says plainly which version is running.

## Running and code style

- Node 26, one package, ES modules. The server runs as `node server/index.ts` with no build step, so server and shared code use **erasable TypeScript only**: no enums, no namespaces, no constructor parameter properties. Relative imports end in `.ts`. Use `import type` for types.
- The web app is React 19 + Vite in `web/`.
- Tests use `node:test` and `node:assert/strict`, in `test/<area>.test.ts`. They must not need the network, a key, or a fixed port (listen on port 0). Keep each file under about 20 seconds; put slow work (OCR) in its own file so files run side by side.
- Comments explain why, not what. No dead code, no TODOs, no console noise.
- Do not run `npm install`; dependencies are already in `package.json`. If you truly need another, say so in your report. Do not edit files you do not own; report what you need changed. Do not run git commands.

## HTTP API

JSON in and out. Errors are `ApiError` with a fitting status. Owner routes need `Authorization: Bearer <ownerToken>`; a wrong or missing token is `404`, the same as a plan that does not exist. Tokens in links are 32 random bytes, base64url.

| Route | Does |
|---|---|
| `GET /api/status` | `AppStatus` |
| `POST /api/plans` `{lang, timezone}` | Creates a plan in `waiting`. Returns `CreatedPlan` |
| `GET /api/plans/:id` | `PlanView`. Supports `?after=<version>`: `204` when nothing changed |
| `PATCH /api/plans/:id` `{lang}` | Changes language. Rebuilds unspoken teach-back lines and the card |
| `DELETE /api/plans/:id` | Deletes everything: rows, photo, wallet card. `204` |
| `POST /api/plans/:id/photo` multipart `photo` | Attaches a photo and starts reading. `202` with `PlanView` |
| `POST /api/plans/:id/sample` `{sample}` | Same, using a sample photo from `demo/photos/` |
| `GET /api/plans/:id/photo` | The cleaned photo when stored locally |
| `PATCH /api/plans/:id/items/:itemId` `{edits?, status?}` | Edits, confirms or removes one item. Returns `PlanView` |
| `POST /api/plans/:id/items/confirm` `{ids}` | Confirms several at once |
| `POST /api/plans/:id/items` `{leftoverId}` or `{text}` | Adds a `care` item from an unused line or typed text, already confirmed |
| `POST /api/plans/:id/check-done` | `checking` to `teaching`. `409` while any item is unconfirmed, or when nothing is confirmed |
| `POST /api/plans/:id/answers` `{questionId, heard, via}` | Grades one answer. Returns `PlanView` |
| `POST /api/plans/:id/finish-early` | Ends teach-back. Unanswered questions become `needs_help` |
| `POST /api/plans/:id/lines/:lineId/audio` | `audio/mpeg`, or `204` when the browser should speak it |
| `POST /api/plans/:id/listen` multipart `audio` | `{heard}`, or `204` when the browser should listen |
| `POST /api/plans/:id/card` | Makes the wallet card and the steps. Returns `PlanView` |
| `POST /api/plans/:id/remind` | Sends the next upcoming step right now. Returns `PlanView` |
| `POST /api/plans/:id/bottle` multipart `photo` | `BottleResult` |
| `GET /api/snap/:token` | `{lang, status}` for the phone that will take the photo |
| `POST /api/snap/:token` multipart `photo` | Attaches the photo from a phone. The link works until a photo is read |
| `GET /api/care/:token`, `GET /api/card/:token` | `PersonView`, caregiver or patient. Supports `?after=` |
| `POST /api/card/:token/steps/:stepId` `{done}` | Patient marks a step done or not done |
| `POST /api/card/:token/bottle` multipart `photo` | `BottleResult` |

The audio route takes a line id, never text. The voice can only say lines the code built from confirmed items, and nobody can use the key to say anything else.

Pages: `/` start, `/plan/:id` the whole flow, `/snap/:token` phone camera, `/card/:token` patient, `/care/:token` caregiver, `/how` how it works.

Limits: photos 12 MB, audio 5 MB, JSON 64 KB, plus a simple per-address rate limit on routes that cost money. Uploads are checked by their bytes, not their name.

## Checking

- `unreadable`, `readers_disagree`, `missing_time` and `missing_amount` block confirming. An edit that supplies the missing thing clears the flag; for `readers_disagree`, a person saving the edit form (even unchanged) clears it. `not_translated` does not block.
- Editable fields are the ones a person can check on the paper: name, strength, amount, unit, times, days, lastDay, food, asNeeded, sign, action, who, date, time, place, phone, text, reason. The server validates every edit. `sourceText` and `box` never change.
- `status: "ask"` is allowed on any item, flagged or not, and lets checking finish. It means "I cannot read this either" or "I am not sure". The item is never spoken as an instruction, never scheduled and never asked about in teach-back. It is listed as something to ask the nurse: in the closing words, on the back of the card, on the patient page and on the caregiver page. Removing an item is only for lines that are not on the paper.
- Editing text in one language clears the other language to `null` when the meaning may have changed.

## Teach-back

`shared/teachback/` is pure functions with no input or output:

```ts
buildIntro(items: PlanItem[], who: { firstName: string | null }, lang: Lang): Line[]
pickQuestions(items: PlanItem[], lang: Lang): { id: string; kind: QuestionKind; itemId: string; prompt: Line }[]   // at most 3
grade(question: { kind: QuestionKind; itemId: string }, heard: string, items: PlanItem[], lang: Lang): Graded
gradeFacts(question, facts: HeardFacts, items, lang): Graded          // same decision, from already extracted facts
reply(question, graded: Graded, attemptNumber: number, items, lang): { lines: Line[]; outcome: Outcome; next: boolean }
buildClosing(questions: { kind: QuestionKind; itemId: string; outcome: Outcome }[], items, lang): Line[]
```

- Order: the medicine most likely to be misunderstood (changed or new, more than once a day, odd hours), then the medicine to stop, then what to do about a warning sign. Fall back to amount or next visit when one is missing.
- One thing per question. Plain words, short sentences. A wrong answer gets the right one, tied to the paper, then the same question again. After two misses the question becomes `needs_help` and goes on the "ask your nurse" list. Never shame, never "Wrong!".
- When code cannot tell, `server/interpret.ts` may ask Claude to turn the words into `HeardFacts`. The request contains the question kind and the person's words. It must not contain the correct answer. The same code then decides.
- **A wrong answer accepted as right is the worst failure.** When in doubt the verdict is `unclear`.

## Steps, card and reminders

- Items due at the same clock time are one step. Steps are made for the next 7 days in the plan's time zone (daylight saving handled) and topped up as they pass.
- A medicine with an end stops. With `days`, reminders cover that many days of doses, counted from its first step after the card is made (`days` times the number of daily times). With `lastDay`, nothing is due after that date. A finished antibiotic or steroid must never keep buzzing.
- A loop checks every 15 seconds for due steps and claims each one in a single SQL update, so two servers never send the same one twice.
- A reminder never arrives late. A step found more than 20 minutes after its time (the server was asleep) is moved on silently with `sentAt: null`, and the card is refreshed once without a buzz. The app never tells anyone to take a late dose or to skip one.
- Lock-screen text is generic, a day and a time and nothing else, and differs from one step to the next, because a phone stays silent when the same text comes twice. It never names a medicine or a condition. The card itself shows details.
- **A real person's card says nothing about health.** WalletWallet's terms (section 5.1) and Google Wallet's rules do not allow health details on an ordinary card. So a card may name medicines, amounts, clinics, warning signs or the person only when `sample` is true, which means the paper itself prints "Not a real patient". Every other card shows a day, a time and the link to the patient's own page, on the front and on the back. The preview card follows the same rule, so what you see is what a phone would get.
- Every push rebuilds the whole card, because an update replaces it.
- `/api/plans/:id/remind` sends the next upcoming step early, for the demo.
- A bottle that matches an `ask` item gets the verdict `ask`, never `take`.

## Privacy

Made for made-up patients. Location data is stripped from photos. Only a first name is kept. The caregiver never gets the photo. Owner tokens are stored hashed. Plans are deleted after `RETENTION_DAYS`, and "Delete everything" does it now. Logs never contain names, medicines, transcripts or tokens.

## The sample paper

`demo/photos/heart.jpg` is a photo of this page. The reader must get every line right.

```
MAPLEWOOD DEMO HOSPITAL                          GOING-HOME INSTRUCTIONS
Sample for demonstration. Not a real patient.

Patient: Rosa Delgado          Left hospital: Friday, January 8, 2027
Why you were here: Heart failure (extra fluid)
Questions? Call the Heart Clinic at 555-0142.

MEDICINES TO TAKE
Furosemide 40 mg (water pill)                                    CHANGED
Take 1 tablet by mouth 2 times a day, at 8:00 AM and 2:00 PM.
Do not take it at bedtime.

Metoprolol succinate 25 mg (heart pill)                              NEW
Take 1 tablet by mouth once a day at 8:00 AM. Take with food.

Atorvastatin 20 mg (cholesterol pill)                               SAME
Take 1 tablet by mouth once a day at 9:00 PM.

STOP TAKING
Ibuprofen (Advil, Motrin). It can make your body hold fluid.

EVERY DAY
Weigh yourself every morning before breakfast. Write it down.

CALL THE HEART CLINIC IF
You gain 3 pounds or more in 1 day, or 5 pounds in 1 week.
Your feet or legs swell more than usual.

CALL 911 IF
You have chest pain.
You cannot catch your breath while resting.

NEXT VISIT
Dr. Okafor, Heart Clinic. Thursday, January 14, 2027 at 10:30 AM.
```

It has a natural trap: told "twice a day", most people answer "morning and night". This one is morning and 2 in the afternoon, because a water pill at night keeps you up.

`demo/photos/stained.jpg` is a second page with different medicines, one line that uses "every morning" instead of a clock time, and a coffee stain over part of one line. The app must flag what it cannot read.

```
MAPLEWOOD DEMO HOSPITAL                          GOING-HOME INSTRUCTIONS
Sample for demonstration. Not a real patient.

Patient: Walter Finch          Left hospital: Friday, January 8, 2027
Why you were here: COPD flare-up (lung infection)
Questions? Call the Lung Clinic at 555-0167.

MEDICINES TO TAKE
Doxycycline 100 mg (antibiotic)                                      NEW
Take 1 capsule by mouth 2 times a day, at 9:00 AM and 9:00 PM, for 5 days.
Take with food. Drink a full glass of water with it.
Do not lie down for 30 minutes after.

Lisinopril 10 mg (blood pressure pill)                              SAME
Take 1 tablet by mouth every morning.

Prednisone 20 mg (steroid for your lungs)                            NEW
Take 2 tablets by mouth once a day at 8:00 AM, for 5 days. Take with food.   <- coffee stain hides "2 tablets"

STOP TAKING
Naproxen (Aleve). It can hurt your stomach with prednisone.

EVERY DAY
Drink 6 glasses of water.

CALL THE LUNG CLINIC IF
You have a fever above 101 F.
You cough up more mucus than before.

CALL 911 IF
Your lips turn blue.
You cannot catch your breath while resting.

NEXT VISIT
Dr. Lindqvist, Lung Clinic. Friday, January 15, 2027 at 2:15 PM.
```
