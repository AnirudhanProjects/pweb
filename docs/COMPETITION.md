# Competition

Checked 24 December 2026. **Opened** means I read the product page or the project's own README. **Search only** means I could not open it, so treat the row as **unconfirmed**. I did not run any of these products.

## The short version

Voice teach-back is not new. "The AI listens, code decides" is not new either: Say It Back uses almost those words, and its demo is also a heart failure patient, a water pill and a daughter who helps.

What we did not find anywhere else is the whole path in one place: a photo of any hospital's paper, each line shown on that photo and confirmed by the person, then dose reminders on a wallet card with no app to install. We have not shown that it works better.

## Closest projects

| Project | What it does | How CarryCare differs, or does not |
|---|---|---|
| [Say It Back](https://github.com/badma025/SayItBack), ForgeHacks 2026. Opened | The patient or carer explains the discharge letter back by voice. Code compares it with the letter and marks each gap beside the exact line. A nurse signs a receipt. | The closest one, and the core idea is the same. It reads a PDF, works in English and stops at the ward door. We read a photo, add Spanish and carry on at home, but have no nurse sign-off. |
| [Discharge Saathi](https://github.com/alzz-26/Discharge-Saathi), Scaler × Wispr Flow. Opened | Photo, PDF or reading aloud, in Hindi or English. Reads the plan back to confirm it, locks unclear medicines, then does voice teach-back. | The same first two steps as ours. Its family alerts are simulated and reminder calls are planned. We add the lines marked on the photo, and working reminders. |
| [SamjhaKya](https://github.com/AdityaPillai28/samjhakya), Scaler × Wispr Flow. Opened | Voice teach-back for families of heart patients in Hindi, Kannada and English. Alerts the nurse, makes dose-time calls and a day-3 check. | It does more than we do after discharge. It needs the hospital to set up the plan; we start from the paper in the patient's hand. |
| [Discharge Decoded](https://github.com/rtmalikian/discharge-decoded). Opened | Photo, PDF or text to a plain plan, checked against the source, with Spanish in one click and automated teach-back. | Very close on paper and language. Medicine reminders are still on its roadmap, and its README describes no caregiver page. |
| [DischargeAI](https://github.com/advik-bhatt/alt-dischargeai). Opened | PDF, text or dictation to a plain plan with a private link for patient and caregiver, a daily check-in and one teach-back question. | It also shares with a caregiver, and also uses plain code for urgent signs. Its README describes no photo input and no reminders. |
| [VozCare AI](https://github.com/Shawn-Bi/Latino-VozCare-AI). Opened | English and Spanish phone calls, using ElevenLabs, about care information a doctor has approved. | A doctor checks its content, which is stronger than a patient checking ours. Its README says teach-back reporting is not built. |
| [CuraPath](https://github.com/kpothuganti/CuraPath). Opened the plan only | Photo or PDF into daily tasks, symptom check-ins and medicine reminders in a phone app. | Its plan covers most of our second half, but needs an app and leaves the family view for later. |

## Products already in use

| Product | What it does | How CarryCare differs, or does not |
|---|---|---|
| [Epic, Emmie for Patients](https://www.epic.com/software/ai-patients/). Opened | Rewrites the After Visit Summary in plain language and turns visit notes into reminders. | The strongest rival, because it is already inside the hospital's system. Its page describes no check that the patient understood. |
| Louise, Project RED, Boston. Opened [the hospital version](https://www.bu.edu/fammed/projectred/meetlouise.html) and [the home version](https://digital.ahrq.gov/ahrq-funded-projects/virtual-patient-advocate-reduce-ambulatory-adverse-drug-events) | An on-screen nurse that teaches the discharge plan. The home version also checked understanding. | The idea is more than 15 years old. In the home trial only 4 of 24 patients used it, which is a fair warning for us. |
| [RxScale Patient Wallet](https://rxscale.com/patient-wallet). Opened | Apple and Google Wallet passes for patients, with order and appointment updates. | Wallet passes in health care are not new. Its page mentions no dose reminders. |
| [Medisafe](https://www.medisafeapp.com/). Opened the home page | Medicine and refill reminders, interaction warnings, family tracking. | Far more complete as a reminder app. It is an app to install, and its home page describes no understanding check. |

## Search only (unconfirmed)

- **medirelay** (Devpost): teach-back in Hindi, checked against a record a clinician confirmed.
- **NYP-Discharge** (Devpost) and **CareSetu**: discharge explainers.
- **Good to Go** (Vocera): records the nurse's own spoken instructions for replay. The 15% fall in readmissions quoted for one hospital came from the vendor.
- **Hippocratic AI**: AI phone calls after discharge. I opened its home page, which does not describe this.
- **PassMint** and **pushnotice.io**: wallet passes for clinics.

ElevenLabs also published a round-up of health hackathon projects in June 2026 (opened). None of them did discharge papers or teach-back.

## The three hardest questions

**1. "Teach-back tools already exist. What is new?"**
Not the teach-back, and not letting code do the marking. What we add is the path around it: any hospital's paper from a photo, every line shown on that photo and confirmed, and reminders that need no app. We have not proved it works better than the others.

**2. "Who checked the Spanish?"**
No qualified translator yet. The English on the paper stays on screen, and anything we have not translated is shown in English and labelled. A US hospital using this would need a qualified human translator to review it, under 45 CFR 92.201(c)(3). Recent studies find AI Spanish close to professional, but close is not checked.

**3. "Does it work, and will a 72-year-old use it?"**
We don't know. We have not tested it with patients. Trials show teach-back improves understanding; the results on readmission are mixed. We found no study of wallet cards for medicine reminders, and about 1 in 5 Americans over 65 have no smartphone, so a caregiver can carry the card. We would measure understanding first.
