# Setting it up

CarryCare runs with no accounts at all. Each key you add swaps one stand-in for the real service, and you can add them in any order.

## 1. See it run

```powershell
npm install
```

```powershell
npm run demo
```

Open http://localhost:8787 and choose a sample paper.

To use a phone, join the same wifi and open the address the terminal prints. If Windows asks whether Node may use the network, allow private networks. Phones only allow the microphone on secure (https) pages, so on this local address the phone can take photos, type and tap answers, but not listen. After step 4 it can listen too.

## 2. Make the accounts

| Service | What changes when you add it | Where to get the key | Name in `.env` |
|---|---|---|---|
| WalletWallet | A real Apple or Google Wallet card that buzzes, in place of the preview | [Sign up](https://www.walletwallet.dev/signup/); the key shows straight away | `WALLETWALLET_API_KEY` |
| ElevenLabs | A natural voice and better listening, in place of the browser's own | [API keys](https://elevenlabs.io/app/developers/api-keys) | `ELEVENLABS_API_KEY` |
| Cloudinary | Photos are cleaned, stored and cropped by Cloudinary, in place of this server | [API keys page](https://console.cloudinary.com/app/settings/api-keys), "API environment variable" | `CLOUDINARY_URL` |
| Anthropic | Claude reads the paper and the built-in reader double-checks it, in place of the built-in reader alone | [Console](https://platform.claude.com/) | `ANTHROPIC_API_KEY` |

What to know before you sign up:

- **WalletWallet:** a new account has every feature for 7 days. Sign up in the week of the event, so the trial covers judging. After that the free plan still makes and updates cards, 1,000 times a month.
- **ElevenLabs:** the free plan has 10,000 credits a month, which is only a few complete conversations about new papers. The first paid plan has 30,000. A line that was spoken once is kept while the server runs, so repeating a sample paper costs nothing more. When credits run out, the browser's voice takes over by itself. If you limit what the key may do, allow Text to Speech, Speech to Text, and reading voices.
- **Cloudinary:** the free plan needs no card.
- **Anthropic:** the model used, Claude Opus 5.6, needs an organisation that allows 30-day data retention, which is the normal setting.

## 3. Add the keys and check them

Copy `.env.example` to `.env` and paste each key after its name. `.env` is never committed.

```powershell
Copy-Item .env.example .env
```

```powershell
npm run check:keys
```

The check makes one small real request to each service and says in plain words what works and what does not.

## 4. Put it online

1. Make a new, empty repository on GitHub and push this folder to it.
2. In the [Render dashboard](https://dashboard.render.com), choose **New**, then **Blueprint**, and connect the repository. Render reads `render.yaml`, which describes the web service and its database.
3. Render asks for each key once. Paste the ones you have and leave the rest empty.
4. Choose **Deploy Blueprint**. When it is live, open the address and then `/how`: it lists which services are live.

Two limits of Render's free plan matter on the day:

- A free service falls asleep after 15 minutes without a visitor and takes about a minute to wake. While it sleeps, no reminder goes out. For the event, move the service to the smallest paid size in its settings, or have a free uptime checker open `/healthz` every 10 minutes.
- A free database stops working 30 days after it is made. Create it within a month of the last day you want it to work.

## 5. Try it on real phones

Do this at least a day before, on one iPhone and one Android phone if you can.

1. Open the live address on a laptop, run a sample paper to the end and make the card.
2. Scan the code with the phone and add the card. Use the phone's own camera and browser: a card cannot be added from inside Instagram, Snapchat or similar apps.
3. Lock the phone, then press the button that sends the next reminder now. The phone should buzz and show a day and a time.
4. Scan the code on the card with a second phone. The caregiver's page should open.

## 6. Print the paper

The printable sample papers are in `demo/print`: `heart.html`, `stained.html` (with the coffee stain) and `labels.html` (bottle labels for the bottle check). Open each in a browser and print at 100% on plain white paper. `node demo/make-print.mjs` writes them again if you change the words. A real sheet in your hand is what makes the demo land.
