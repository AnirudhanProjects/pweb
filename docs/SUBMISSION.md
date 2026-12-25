# Submission text

Ready to paste into Devpost, field by field. Read it once in your own voice and change anything that does not sound like you. Everything here is true of the code as it stands; if you change the code, change the claim.

Before you submit, check the event's rule on code written beforehand. If it says all code must be written during the event, ask the organisers before entering this, and say plainly when it was built.

---

## Name

CarryCare

## Tagline

Your hospital papers, read back to you until they make sense, then carried on your phone.

## Inspiration

Leaving hospital, you are handed a page of instructions while you are tired, scared and packing a bag. In a study of older patients just home after a heart or lung problem, they had no understanding of 8 in 10 of the medicines they had been told to stop. In another, 78 in 100 people leaving an emergency department had missed at least part of what they were told, and most of them did not know it.

Nurses have a good answer to this. It is called teach-back: ask the person to say it in their own words, and explain again what did not land. It takes time that a ward often does not have. CarryCare does it from the paper that is already in the person's hand.

(If you have a true reason of your own, a parent or grandparent who came home with a page like this, start with that instead.)

## What it does

1. **Check.** You photograph the paper. Each instruction it finds is highlighted on your own photo, and you confirm it, one line at a time. If a line is smudged, it says it cannot read it and will not guess.
2. **Talk it through.** A voice explains the plan in English or French, then asks you to say three things back. Tell it you take your water pill "morning and night" and it shows you your own paper: 8 in the morning and 2 in the afternoon.
3. **Carry it.** Your next step goes on a card in Apple Wallet or Google Wallet. There is no app to install. When a step is due the phone buzzes, without naming a medicine on the lock screen. A daughter in another city scans the code on the card and sees what was understood and what still needs a nurse.

## How I built it

One rule shaped everything: **the reader copies, the person confirms, ordinary code decides.** An AI model may copy what is printed. It never decides whether an answer is right, and it never writes a word the voice says.

- **Cloudinary** and its React starter kit handle the photo. It straightens the light and sharpness, and cuts each instruction out of the full-size original, so every question sits next to the real printed words. Only plain corrections are used, because a generative tool could redraw a smudged 1 as a 7.
- **Claude** reads the cleaned photo into structured lines. A second, unrelated reader (Tesseract) reads the same photo, and any word or number the two disagree on is locked until a person settles it.
- **ElevenLabs** speaks and listens. The server only accepts the id of a line built from confirmed items, never text, so the voice cannot be made to say anything else.
- **WalletWallet** makes the card, updates it and sends each buzz. An update replaces the whole card, so the card is rebuilt from the confirmed plan every time.
- **Render** runs the server, the Postgres database and the clock. Each reminder is claimed in one database step, so two copies of the server can never send the same one twice, and a late reminder is never sent at all.

The front end is React, the server is Node with Hono, and one set of types is shared by both.

## Challenges

**Never accepting a dangerous answer.** "Morning and night" sounds right for "twice a day" and is wrong for this pill. The grader has to understand meals, fillers, second thoughts and everyday Canadian French, and when it cannot tell, it has to ask again. A separate AI, which never saw the grading code, wrote the English answers it is tested on; the French ones are translations, so they are a check rather than an independent test. On the 160 answers held back for the final test, it accepted none of the wrong ones as right. It is cautious on purpose, and that has a cost: with no AI helper switched on, 40 of the 64 right answers in that test were asked again instead of accepted.

**Pointing at the paper.** People photograph paper at an angle, folded, under a kitchen light. The highlighter has to land on the right words anyway.

**Working when things fail.** Every service has a fallback, so the app runs from start to finish with no keys and no outside service: a built-in reader, the browser's own voice, a card preview and a small built-in database.

## What I am proud of

It says "I can't read this" out loud, and hands that line to a nurse.

## What I learned

The hard part of using AI in health is deciding what it is not allowed to do.

## What's next

Sitting with nurses and patients to watch where it goes wrong. A qualified medical translator checking every French phrase. Papers from more hospitals.

## Built with

react, typescript, vite, node.js, hono, postgresql, cloudinary, elevenlabs, walletwallet, render, claude, tesseract

## AI use

Claude Code wrote most of the code, from my direction. Claude also wrote the test answers, separately and without seeing the grading code. No clinician has reviewed this project, and the patients and hospital in it are made up.

---

## If a prize asks how you used its product

**Cloudinary.** The project starts from Cloudinary's React starter kit. The photo of the paper is the evidence for everything on screen: the same cleaned picture goes to the reader and to the page, and each instruction is cropped live from the full-size original by its position. I kept to plain corrections on purpose, because this is a medical paper.

**ElevenLabs.** The voice is the teacher. It explains the plan in two languages, listens to the answer, and explains again what did not land. Medicine names from the paper are given to the transcriber as words to expect. The voice can only read lines that code built from what the person confirmed.

**WalletWallet.** The card is the product people keep. It shows the next step, it changes after every dose time, and its code opens the caregiver's page. When someone deletes their plan, the card is emptied before it is switched off, because a card that is only switched off keeps its text on the phone.

**Render.** One file describes the web service and the database, and the whole app deploys from it. The reminder clock survives restarts and never sends the same step twice.
