# Demo script

About three minutes. Laptop on the table, a phone in your hand, the printed heart paper (`demo/print/heart.html`) beside you. Practise it twice end to end on the machine you will use, with the keys you will have on the day.

## Before judges arrive

- Run `npm run check:keys`, then open `/how` and check which services show as live.
- Open the start page on the laptop. Have the phone unlocked, on the same wifi (or on the Render address), with the camera ready.
- Turn the laptop's sound up. If the room is loud, answer by typing; it is graded the same way.
- If you have added a card to the phone before, remove it, so the judges see it arrive.

## 1. The problem (20 seconds)

> "When you leave hospital you get a page like this, while you're tired and packing a bag. Older patients home after a heart stay often haven't understood the medicines they were told to stop, and most don't know they missed something. Nurses fix this by asking people to say it back. CarryCare does that from the paper in your hand."

Hold up the printed paper.

## 2. Check (40 seconds)

1. On the laptop, choose **Use my phone's camera**. Scan the code with the phone and photograph the printed paper. (No time, or the light is bad? Choose the **Heart failure papers** sample instead. It goes through the same reader.)
2. While it reads: "Every line you'll see is copied from the photo. Nothing is made up."
3. On the first line, point at the yellow highlight on the photo: "Yellow always means: this is on your paper." Press **Yes, that matches**.
4. Go through the rest quickly. "If a line were smudged, it would say so and not let me confirm it. I'll show that in a moment."

## 3. Talk it through (60 seconds)

1. Press start and let the voice explain a few lines, then skip ahead if you need to. The paper moves to each line as it is spoken.
2. First question: "When do you take Furosemide, your water pill?" Answer **"Morning and night"**.
3. "That's what most people say for twice a day, and it's wrong for this pill." The reply points at the paper: 8 in the morning and 2 in the afternoon.
4. Answer **"8 in the morning and 2 in the afternoon"**. Then **"Advil"** for the medicine to stop ("it knows Advil is ibuprofen"), and **"Call 911"** for chest pain.
5. "The AI never decides whether I'm right. Ordinary code does, and when it can't tell, it asks again. On 160 test answers written separately, it accepted none of the wrong ones."

To show Spanish, switch the language at the top before starting. Every spoken line and every screen changes.

## 4. Carry it (40 seconds)

1. Make the card. Scan its code with the phone and add it to the wallet.
2. Lock the phone. On the laptop, press the button that sends the next reminder now. The phone buzzes with a day and a time, and no medicine name: "anyone in the room can see a lock screen."
3. Open the card: it shows what to take now, with the printed name and the amount.
4. Scan the code on the card with a second phone, or a judge's phone: "This is the daughter in another city. She sees what was understood and what still needs a nurse."

## 5. If there is time: the coffee stain (20 seconds)

Choose the **Lung papers with a coffee stain** sample. On the prednisone line: "It can't read how many tablets, so it says so. I can fill it in from the paper, or put it on the ask-your-nurse list. It never guesses."

## Close (10 seconds)

> "The reader copies, the person confirms, ordinary code decides. It says 'I can't read this' out loud, and hands that line to a nurse."

## If something goes wrong

- **The photo won't read:** use a sample paper. Say so: "same reader, sample photo".
- **No sound or the microphone won't work:** type the answers. On a phone, the microphone only works on an https address (the Render one).
- **The card won't add:** the phone has to use its own camera and browser, not an app's built-in one. Without a WalletWallet key, the card is a preview on screen, which still shows exactly what the phone would get.
- **Render is slow to wake:** open the address a few minutes before, or use a paid instance on the day (docs/SETUP.md, step 4).

Questions judges often ask, with short answers, are in [JUDGES.md](JUDGES.md).
