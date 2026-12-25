# Questions judges ask

Short answers to say out loud. Every figure is in [SOURCES.md](SOURCES.md). If you do not know something, say so: "I haven't tested that" is a better answer than a guess.

## The idea

**Isn't this just a chatbot with a photo?**
No. The AI is only allowed to copy what is printed. A person checks each line against the photo, and ordinary code does the rest: it writes what the voice says, marks the answers and sets the reminders. Nothing the AI made up can reach the patient's ears.

**What is new here?**
Reminder apps assume you already understood the paper. This finds out whether you did, by having you say it back, and points at the exact line on your own paper when you did not.

**Why these patients?**
Older patients who had just left hospital with a heart or lung problem had no understanding of 8 in 10 of the medicines they were told to stop. And most people who miss something do not know they missed it.

**Does saying it back work?**
In a randomized trial it helped people understand their medicines, self-care and follow-up. Whether it keeps people out of hospital is not settled, so I don't claim that.

**Who would pay?**
Hospitals. Medicare cuts payments, by up to 3 percent, to hospitals where too many patients come back within 30 days. Heart failure and COPD, the two sample papers here, are both on its list.

## Safety

**What if it reads 40 as 400?**
Two different readers look at the same photo. If they disagree on a number, that line is locked until a person looks at it. And every line is shown next to the strip of photo it came from.

**What if it can't read something?**
It says so and will not let you confirm that line until you fill it in from the paper. If you can't read it either, it goes on the "ask your nurse" list. The coffee-stained sample shows this.

**What if it marks a wrong answer as right?**
That is the mistake I worked hardest to avoid. The answers are marked by code, and when it can't tell, it asks again. I tested it on 80 English answers written separately, by an AI that never saw the grading code, and it accepted none of the wrong ones. I have 80 French ones too, but those are translations, so they count as a check rather than an independent test. The results are on the "How it works" page. No nurse has reviewed that test yet.

**What if someone misses a dose?**
It never says to take it late or to skip it. A reminder that would arrive more than 20 minutes late is not sent. The page says what time it was for and to ask the nurse or pharmacist.

**Is it medical advice?**
It repeats the hospital's own instructions. It never adds one, and never calls anything safe.

**Who checked the French?**
Not a qualified medical translator yet. It is Canadian French, written with AI help. The English on the paper stays on screen beside every line. Before real patients, a qualified translator would review every phrase.

## Privacy

**Why does my card only say a day and a time?**
Wallet services do not allow a real person's health details on an ordinary card (WalletWallet's terms, section 5.1, and Google Wallet's rules). So the card names medicines only when the paper itself prints "Not a real patient", as both sample papers do. For anyone else it shows a day, a time and a link to the patient's own page, which says what to take. With real patients, the hospital would have to issue the card.

**Is it HIPAA compliant?**
No, and I would not use it with real patients today. That needs signed agreements with each service, access logs and a security review. The demo uses made-up patients.

**What do you keep?**
A first name, the confirmed lines and the photo without its location data. Everything is deleted after 30 days, or at once with "Delete everything". The caregiver never sees the photo, and the lock screen never names a medicine.

## The build

**Why a wallet card and not an app?**
There is nothing to install, it works on iPhone and Android, and it can buzz. About 8 in 10 Americans over 65 have a smartphone.

**And people without a smartphone?**
Their caregiver can carry the card.

**What does each service do?**
Cloudinary cleans the photo and cuts out each line, so you always see the words themselves. ElevenLabs speaks and listens. WalletWallet makes the card and sends each buzz. Render runs the server, the database and the clock that decides when a step is due.

**Why not ElevenLabs' conversational agent?**
I planned to use it. An agent chooses its own words, and here it must not. So the voice can only read lines the code built from what the person confirmed.

**What was hard?**
Getting the highlight to land on the right words of a crumpled, tilted photo, and marking spoken answers without ever accepting a dangerous one.

**What would you do next?**
Sit down with nurses and patients and watch them use it. Then a translator's review, and papers from more hospitals.

**Did you use AI to build it?**
Yes, a lot. I chose the problem and the rules, and Claude Code wrote most of the code. (Say this plainly. Before the event, read through `shared/teachback` and `server/reader` so you can explain them.)
