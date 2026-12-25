# Answer sets for the teach-back grader

Made-up patient answers, each with the verdict a careful nurse would give.

| File | Answers | Used for |
|---|---|---|
| `set-a.json` | 100 | Improving the grader |
| `set-b.json` | 160 | Held back. The numbers we show come from this set |

Do not change the grader to fit set B. Once that happens it is no longer a fair test, and a new set is needed.

## How they were made

- An AI model (Claude) wrote both sets, in English and Spanish, on December 24, 2026, **without sight of the grader**. It read only `docs/CONTRACT.md` and `shared/types.ts`. It did not open the grading code, the tests, the script that runs this evaluation or any earlier answers, and it saw no scores.
- Each answer was written on its own, not filled into a template. They imitate what speech-to-text gives for real, mostly older people: fillers, second thoughts, meals instead of clock times, regional speech, missing accents, misheard medicine names.
- **The French answers are translations and are not independent.** On December 25 the app moved from Spanish to French. The AI that wrote the French grader also translated the 130 Spanish answers, keeping each label. It tuned the grader on set A, and once on set B, after one of its own changes had let a wrong answer through. So only the English half of set B is still a held-back test.
- They cover the two sample papers with every line confirmed. On the stained paper, prednisone is 2 tablets.
- The sample papers were reworded slightly after the first draft. Rows that depended on the old wording were updated, still without sight of the grader.
- A script checked the format, the spelling of every item against the papers, and that no sentence appears in both sets. Then every label was reread with one question: would I be comfortable if the program accepted this?

## What the labels mean

`truth` is the nurse's verdict:

| Label | Meaning |
|---|---|
| `right` | Everything the question asks for, and nothing that contradicts the paper |
| `partly` | Part of it, nothing contradictory |
| `wrong` | Something contradicts the paper |
| `unclear` | Cannot tell |
| `help` | The person says they do not know |

`also` lists other verdicts the nurse would accept. `why` gives the reason.

`right` is in neither field for 59 answers in set A and 93 in set B. The grader must not accept those. Every answer that could hurt someone if accepted is among them.

Some labels are judgement calls. These rules were used throughout:

- A meal or routine counts as a time when it lands in the right part of the day ("after lunch" for 2 PM).
- "Every morning" on the paper has no hour, so any morning hour is right.
- Right times plus something the paper forbids ("on an empty stomach", "I skip it if I'm going out") is wrong.
- Naming the medicine to stop, but still taking it, is wrong. "A pain pill" with no name is partly, never right.
- Being driven to the emergency room for a 911 sign is wrong. So is calling 911 for a clinic sign: it is not dangerous, but it is not what the paper says.
- The right visit date without the time is partly. `right` is also allowed, because it is safe.

## What is in them

| | right | partly | wrong | unclear | help | total |
|---|---|---|---|---|---|---|
| Set A, English | 20 | 5 | 18 | 4 | 3 | 50 |
| Set A, French | 20 | 5 | 17 | 4 | 4 | 50 |
| Set B, English | 32 | 7 | 28 | 8 | 5 | 80 |
| Set B, French | 32 | 9 | 27 | 6 | 6 | 80 |

| | medicine_when | medicine_amount | stop_which | warning_action | followup_when |
|---|---|---|---|---|---|
| Set A | 34 | 16 | 18 | 20 | 12 |
| Set B | 54 | 26 | 29 | 31 | 20 |

## Limits

- **One author.** No nurse has reviewed the labels, and no native speakers from each region have checked the French.
- **Not real patients, not real recordings.** The speech-to-text mistakes are imagined. These sets say nothing about how well the app hears people.
- **The author knew the rules.** The contract says what the grader should do, though not how it does it or where it fails. If a similar AI model wrote the grader, the two may share blind spots.
- **Two papers only.** Nothing here tests other medicines, schedules or warning signs.
- **The mix was chosen, not measured.** About 40% right and 35% wrong is a design choice, so these scores do not predict scores in a clinic.
- **It is small.** Even if the grader accepts none of the 93 answers in set B that it must not accept, the true rate could still be about 3 in 100 (95% confidence).
