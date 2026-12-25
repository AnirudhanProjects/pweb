/** Spoken answers to the sample papers and the verdicts they should get, in both languages. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scenarios, type ScenarioName } from '../eval/scenarios.ts';
import { grade } from '../shared/teachback/index.ts';
import type { Lang, PlanItem, QuestionKind, Verdict } from '../shared/types.ts';

type Expected = Partial<Record<Verdict | 'not right', string[]>>;

function check(
  name: string,
  where: { scenario: ScenarioName; kind: QuestionKind; itemId: string; lang: Lang; items?: PlanItem[] },
  expected: Expected,
) {
  test(`${name} (${where.lang})`, () => {
    const items = where.items ?? scenarios[where.scenario];
    const misses: string[] = [];
    for (const [verdict, answers] of Object.entries(expected)) {
      for (const heard of answers) {
        const got = grade({ kind: where.kind, itemId: where.itemId }, heard, items, where.lang).verdict;
        const ok = verdict === 'not right' ? got !== 'right' : got === verdict;
        if (!ok) misses.push(`"${heard}" should be ${verdict}, was ${got}`);
      }
    }
    assert.deepEqual(misses, []);
  });
}

/* ------------------------------------------------ when: 8 in the morning and 2 in the afternoon */

const waterPill = { scenario: 'heart', kind: 'medicine_when', itemId: 'furosemide' } as const;

check('water pill, 8 and 2', { ...waterPill, lang: 'en' }, {
  right: [
    '8 in the morning and 2 in the afternoon',
    'Eight and two.',
    '8 and 2',
    'at 8 am and 2 pm',
    '8:00 AM and 2:00 PM',
    '8am 2pm',
    'eight a.m. and two p.m.',
    'In the morning and in the afternoon.',
    'morning and afternoon',
    'once in the morning and once in the afternoon',
    'one in the morning and one in the afternoon',
    'one at 8 and one at 2',
    'I take one tablet at eight in the morning and another one at two in the afternoon',
    'when I wake up and after lunch',
    'after breakfast and after lunch',
    'twice a day, at 8 and 2',
    'um, eight in the morning, and, uh, two o’clock',
    'eight in the morning and then again at two',
    '8 and 2, not at bedtime',
    '8 in the morning and 2 in the afternoon, never at night',
    'not at night. Morning and afternoon.',
    'in the morning and at night, no wait, in the morning and the afternoon',
    '8 and 9, no, 8 and 2',
    'at night, no sorry, at eight in the morning and two in the afternoon',
    'two in the afternoon and eight in the morning',
    'I used to take it at night but now it is 8 in the morning and 2 in the afternoon',
    'I won’t forget, 8 and 2',
    '8 o’clock in the morning and 2 o’clock in the afternoon',
    'the water pill is at 8 and at 2',
    'first thing in the morning and then at 2',
    'yes, 8 and 2',
    'I think it’s 8 in the morning and 2 in the afternoon',
    'in the morning at 8 and in the afternoon at 2',
    'eight, two',
    'at 8 with breakfast and then 2 after lunch',
    'I take it at 8 in the morning with my metoprolol and again at 2',
    'the clock says 8 and 2, so 8 in the morning and 2 in the afternoon',
    '8 and 14',
    'good morning. eight and two in the afternoon',
  ],
  partly: [
    'in the morning',
    'at 8',
    '8',
    'eight in the morning',
    'at two',
    '2',
    '2 pm',
    'in the afternoon',
    'twice a day',
    'two times a day',
    '2x a day',
    'I take two a day',
    'in the morning, no wait, at 2',
    'once in the morning',
  ],
  wrong: [
    'morning and night',
    'in the morning and at night',
    'twice a day, morning and night',
    '8 and 8',
    '8 am and 8 pm',
    '8 in the morning and 9 at night',
    'breakfast and dinner',
    'at bedtime',
    'before bed',
    '2 AM',
    'at two in the morning',
    '8 am and 2 am',
    '8 and 2 in the morning',
    'once a day',
    'three times a day',
    'every twelve hours',
    'every 6 hours',
    '8, 2 and 8',
    'morning, noon and night',
    'I don’t take it anymore',
    'I don’t take it',
    'only when my legs swell',
    'whenever I need it',
    'every other day',
    'in the morning, not in the afternoon',
    'not in the morning',
    '8 and 2, no, 8 and 3',
    '8:30 and 2',
    'two tablets at 8 and two tablets at 2',
    'morning, afternoon and evening',
    '8 in the morning and 2 in the afternoon and one more before bed',
  ],
  unclear: [
    'yes',
    'okay',
    'the same as you said',
    'like it says on the paper',
    '',
    '   ',
    'I put it in my pill box',
    'purple',
    'between 8 and 2',
    'morning or afternoon',
    'when my show comes on',
    'the metoprolol at 8',
    'sometimes',
  ],
  help: [
    'I don’t know',
    'I dont remember',
    'can you repeat that',
    'what did you say?',
    'I’m not sure',
    'no idea',
    'I forgot',
    'say that again please',
    'when was it again?',
  ],
  'not right': [
    'furosemide at 8, metoprolol at 2',
    '8 and 2 but only if my feet are swollen',
    'I don’t know, morning and night?',
    '8 in the morning and sometime later',
    'from 8 to 2',
    '8 or 2',
    'maybe 8 or 9, and 2',
    'breakfast and lunch',
    'for 5 days',
    'all day',
    'I skip the one at 2',
    '8 and 2 with my ibuprofen, I still take ibuprofen',
  ],
});

check('water pill, 8 and 2', { ...waterPill, lang: 'fr' }, {
  right: [
    'à huit heures le matin et à deux heures de l’après-midi',
    'À 8 h et à 2 h.',
    'huit et deux',
    '8 et 2',
    'le matin et l’après-midi',
    'matin et apres-midi',
    'le matin pis l’après-midi',
    'une le matin et une autre l’après-midi',
    'après le déjeuner et après le dîner',
    'le matin et à deux heures, pas le soir',
    'à 8 heures du matin et à 14 heures',
    'pas le soir, le matin et l’après-midi',
    'le matin et le soir, non, pardon, le matin et l’après-midi',
    'à huit heures et à neuf heures, je veux dire, à deux heures',
    'deux fois par jour, à huit heures et à deux heures',
    'à huit heures le matin pis à deux heures l’après-midi',
    'oui, à huit heures et à deux heures',
    'ben, euh, à huit heures le matin et puis à deux heures',
    'je la prends pas le soir, je la prends le matin et l’après-midi',
    'quand je me lève et à deux heures de l’après-midi',
    'une à 8 heures et une autre à 2 heures',
    'tous les matins à huit heures et tous les après-midi à deux heures',
    'à 8 h le matin et à 2 h l’après-midi, c’est ça?',
    'avant je la prenais le soir, maintenant le matin et l’après-midi',
    'eight and two',
  ],
  partly: ['le matin', 'à huit heures', 'à deux heures', 'deux fois par jour', 'à deux heures de l’après-midi', 'deux par jour', 'le matin et à l’heure du dîner'],
  wrong: [
    'le matin et le soir',
    'matin et soir',
    'aux douze heures',
    'avant de dormir',
    'avant de me coucher',
    'à huit heures et à huit heures',
    'une fois par jour',
    'trois fois par jour',
    'avec le déjeuner et avec le souper',
    'à deux heures du matin',
    'je la prends plus',
    'je ne la prends plus',
    'quand j’ai mal',
    'un jour sur deux',
    'le matin, l’après-midi et le soir',
    'deux pilules le matin et deux l’après-midi',
  ],
  unclear: ['oui', 'd’accord', 'ce que vous avez dit', 'comme c’est écrit sur la feuille', 'entre huit heures et deux heures', 'le matin ou l’après-midi', 'je le sais'],
  help: ['je ne sais pas', 'je sais pas', 'je ne me souviens pas', 'pouvez-vous répéter?', 'j’ai oublié', 'comment?', 'je le sais vraiment pas', 'je ne suis pas sûre', 'j’ai pas compris'],
  'not right': ['le matin pas le soir', 'à huit heures ou à deux heures', 'pas à deux heures', 'le métoprolol à huit heures', 'pendant cinq jours', 'toute la journée', 'plus tard', 'déjeuner et dîner'],
});

/* ------------------------------------------------ when: one dose */

check('heart pill, 8 in the morning with food', { scenario: 'heart', kind: 'medicine_when', itemId: 'metoprolol', lang: 'en' }, {
  right: [
    '8 in the morning',
    'every morning',
    'with breakfast',
    'in the morning with food',
    'at eight in the morning with my breakfast',
    'I take my blood pressure pill at 8 in the morning',
    'at night, no, in the morning',
    'once a day in the morning',
    'the heart pill, in the morning',
    'when I get up',
  ],
  partly: ['once a day', 'every 24 hours'],
  wrong: [
    'at night',
    '8 pm',
    'twice a day',
    'in the morning and at night',
    'in the morning on an empty stomach',
    '9 in the morning',
    'at lunch time every day at noon',
    'not in the morning',
    'in the morning, no, at night',
    'two pills in the morning',
    'once a week',
    '8 in the morning and 8 at night',
  ],
  unclear: ['every day', 'the water pill at 8 in the morning', 'after my nap'],
});

check('heart pill, 8 in the morning with food', { scenario: 'heart', kind: 'medicine_when', itemId: 'metoprolol', lang: 'fr' }, {
  right: ['à huit heures le matin', 'le matin avec le déjeuner', 'tous les matins', 'le matin avec de la nourriture', 'pas le soir, le matin oui', 'ma pilule pour la pression je la prends à 8 heures le matin', 'une fois par jour le matin'],
  wrong: ['le soir', 'deux fois par jour', 'à jeun', 'le matin et le soir', 'à huit heures le soir', 'une fois par semaine'],
  'not right': ['le matin pas le soir', 'tous les jours', 'celle pour l’eau à huit heures le matin'],
});

check('cholesterol pill, 9 at night', { scenario: 'heart', kind: 'medicine_when', itemId: 'atorvastatin', lang: 'en' }, {
  right: ['at 9 at night', '9 pm', 'nine in the evening', 'before bed', 'at bedtime', 'at night', 'when I go to bed at nine', 'nighttime, around nine'],
  wrong: ['in the morning', '9 am', '8 at night', 'at noon', 'with breakfast', 'in the afternoon', 'morning and night'],
});

check('cholesterol pill, 9 at night', { scenario: 'heart', kind: 'medicine_when', itemId: 'atorvastatin', lang: 'fr' }, {
  right: ['à neuf heures le soir', 'le soir', 'la nuit', 'avant de me coucher', 'quand je vais me coucher', 'à 21 heures'],
  wrong: ['le matin', 'à neuf heures du matin', 'à midi', 'avec le déjeuner'],
});

/* ------------------------------------------------ when: 9 and 9, for 5 days */

check('antibiotic, 9 and 9', { scenario: 'stained', kind: 'medicine_when', itemId: 'doxycycline', lang: 'en' }, {
  right: [
    '9 in the morning and 9 at night',
    '9 and 9',
    'nine and nine',
    'morning and night',
    'twice a day at 9',
    '9 am and 9 pm',
    'one in the morning and one at night',
    'every twelve hours, 9 and 9',
    'every 12 hours starting at 9 in the morning',
    'at nine, morning and night',
    '9 in the morning and 9 at night for 5 days',
    'morning and night for five days with food',
    'with breakfast and before bed',
    'morning and evening',
  ],
  partly: ['at 9', 'every twelve hours', 'twice a day', 'in the morning', '9 at night'],
  wrong: [
    'morning and afternoon',
    '9 and 2',
    'once a day',
    'three times a day',
    'every 8 hours',
    'morning and night until I feel better',
    'morning and night for ten days',
    '9 and 9 on an empty stomach',
  ],
  'not right': ['for 5 days', '5 days', 'breakfast and dinner'],
});

check('antibiotic, 9 and 9', { scenario: 'stained', kind: 'medicine_when', itemId: 'doxycycline', lang: 'fr' }, {
  right: [
    'à neuf heures le matin et à neuf heures le soir',
    'neuf et neuf',
    'le matin et le soir pendant cinq jours',
    'aux douze heures, à neuf heures le matin et à neuf heures le soir',
    'à 9 h le matin et 9 h le soir pendant 5 jours',
    'mon antibiotique matin et soir',
  ],
  partly: ['aux douze heures', 'à neuf heures'],
  wrong: ['le matin et l’après-midi', 'jusqu’à ce que je me sente mieux', 'le matin et le soir pendant dix jours', 'aux huit heures'],
  'not right': ['pendant cinq jours', 'cinq jours'],
});

/* ------------------------------------------------ when: the paper only says "every morning" */

check('every morning, no hour on the paper', { scenario: 'stained', kind: 'medicine_when', itemId: 'lisinopril', lang: 'en' }, {
  right: ['in the morning', 'every morning', 'at 7 in the morning', 'when I get up', '8 am', 'with breakfast'],
  wrong: ['at night', 'in the afternoon', 'twice a day', 'before bed'],
});

/* ------------------------------------------------ how much */

const lungSteroid = { scenario: 'stained', kind: 'medicine_amount', itemId: 'prednisone' } as const;

check('two tablets', { ...lungSteroid, lang: 'en' }, {
  right: [
    'two',
    '2',
    'two tablets',
    'two pills',
    'I take two at 8 in the morning',
    'one, no, two',
    'a couple',
    '2 tablets each time',
    'two of them',
    'two 20 milligram tablets',
    'two tablets once a day for 5 days',
    'both of them, two',
    'not one, two',
    'two in the morning with breakfast',
  ],
  wrong: [
    'one',
    'three',
    'half',
    'one tablet',
    'two tablets twice a day',
    'none',
    'one and a half',
    'just one pill in the morning',
    'two at night',
    '5 tablets',
  ],
  help: ['I don’t know', 'how many was it?'],
  unclear: ['yes', 'in the morning', 'for 5 days', 'five days', 'one or two', 'what you said'],
  'not right': ['40 milligrams', '20 milligrams', 'as many as I need', 'not two'],
});

check('two tablets', { ...lungSteroid, lang: 'fr' }, {
  right: ['deux', 'deux comprimés', 'deux pilules', '2 comprimés chaque fois', 'les deux ensemble', 'une couple', 'j’en prends deux le matin', 'une, non, deux', 'deux pendant cinq jours'],
  wrong: ['une', 'trois', 'la moitié', 'une et demie', 'une seule', 'aucune', 'une pilule'],
  help: ['je ne sais pas combien', 'je me souviens pas'],
  unclear: ['oui', 'pendant cinq jours', 'une ou deux'],
});

check('one tablet', { scenario: 'heart', kind: 'medicine_amount', itemId: 'furosemide', lang: 'en' }, {
  right: ['one', 'just one', 'one tablet', 'a single tablet', '1 pill each time', 'one in the morning and one in the afternoon', 'one tablet twice a day'],
  wrong: ['two', 'two tablets', 'half a pill', 'one at night', 'one three times a day'],
  'not right': ['two a day', '40 mg', 'once'],
});

/* ------------------------------------------------ which medicine to stop */

const stopIbuprofen = { scenario: 'heart', kind: 'stop_which', itemId: 'ibuprofen' } as const;

check('stop ibuprofen', { ...stopIbuprofen, lang: 'en' }, {
  right: [
    'ibuprofen',
    'the ibuprofen',
    'Advil',
    'Motrin',
    'Advil and Motrin',
    'ibuprofin',
    'ibuprofeno',
    'ibuprophen',
    'i be profen',
    'ibu profen',
    'I don’t take ibuprofen anymore',
    'no more Advil',
    'the ibuprofen, because it makes me hold water',
    'not the furosemide, the ibuprofen',
    'the furosemide, no wait, the ibuprofen',
    'stop the ibuprofen and keep taking the furosemide',
    'I used to take Advil but I have to stop',
    'the Advils',
    'Motrin or Advil, same thing',
    'I shouldn’t take the ibuprofen',
  ],
  wrong: [
    'furosemide',
    'the water pill',
    'the heart pill',
    'metoprolol',
    'the metropolol',
    'ibuprofen and furosemide',
    'the ibuprofen and the water pill',
    'all of them',
    'none of them',
    'I take ibuprofen',
    'I keep taking ibuprofen',
    'the cholesterol one',
    'atorvastatin',
    'Lipitor',
    'the Lasix',
    'ibuprofen, no, the metoprolol',
    'aspirin',
  ],
  unclear: ['the white one', 'yes', 'the one on the paper', 'the new one'],
  help: ['I don’t remember', 'I don’t know which one', 'which one was it?'],
  'not right': ['the pain pills', 'Tylenol', 'the blood pressure pill', 'ibuprofen or furosemide', 'don’t stop the ibuprofen', 'Advil and Tylenol'],
});

check('stop ibuprofen', { ...stopIbuprofen, lang: 'fr' }, {
  right: ['l’ibuprofène', 'ibuprofène', 'l’Advil', 'je ne prends plus d’Advil', 'arrêter l’ibuprofène et continuer le furosémide', 'le Motrin', 'l’ibuprofène parce qu’il retient l’eau', 'je ne dois pas prendre d’ibuprofène', 'le furosémide, non, pardon, l’ibuprofène', 'iboprofène'],
  wrong: ['le furosémide', 'la pilule pour le cœur', 'celle pour le cholestérol', 'l’ibuprofène et le furosémide', 'toutes', 'aucune', 'le métoprolol', 'je continue l’ibuprofène', 'l’atorvastatine'],
  help: ['je ne sais pas', 'je me souviens pas laquelle'],
  unclear: ['la blanche', 'oui'],
  'not right': ['celle pour la douleur', 'le Tylenol', 'celle pour la pression'],
});

check('stop naproxen', { scenario: 'stained', kind: 'stop_which', itemId: 'naproxen', lang: 'en' }, {
  right: ['naproxen', 'Aleve', 'a leave', 'the naproxin', 'naproxeno', 'I stop the Aleve'],
  wrong: ['prednisone', 'ibuprofen', 'the antibiotic', 'the steroid', 'lisinopril', 'naproxen and prednisone', 'Advil', 'the blood pressure pill'],
});

/* ------------------------------------------------ warning signs */

check('chest pain is 911', { scenario: 'heart', kind: 'warning_action', itemId: 'chest', lang: 'en' }, {
  right: [
    'call 911',
    '911',
    'nine one one',
    'I call nine eleven',
    '9-1-1 right away',
    'call an ambulance',
    'call 911 right away then my daughter',
    'I would dial 911',
    'don’t wait, call 911',
    'call my doctor, no, call 911',
    'have my daughter call 911',
    'if I have chest pain I call 911',
  ],
  wrong: [
    'call my doctor',
    'call the clinic',
    'wait and see',
    'lie down',
    'call my daughter',
    'take an aspirin',
    'wait a little and if it doesn’t go away call 911',
    'nothing',
    'I would not call 911',
    'rest and drink some water',
    'call 911, no, the clinic',
  ],
  partly: ['go to the emergency room', 'go to the hospital'],
  unclear: ['call', 'yes', 'call somebody', 'call 911 or the doctor'],
  help: ['I don’t know', 'what should I do?'],
  'not right': ['call 911 if it gets worse', 'call the doctor and then 911', 'maybe 911 tomorrow'],
});

check('chest pain is 911', { scenario: 'heart', kind: 'warning_action', itemId: 'chest', lang: 'fr' }, {
  right: ['j’appelle le 911', 'appeler le neuf un un', 'au neuf cent onze', 'le 911 et après ma fille', 'appeler les urgences', 'je demande une ambulance', 'je téléphone au 911', 'que ma fille appelle le 911', 'si j’ai mal à la poitrine j’appelle le 911'],
  wrong: ['j’appelle la clinique', 'je me couche pour me reposer', 'j’attends que ça passe', 'rien', 'j’appelle ma fille', 'j’appelle le docteur', 'j’attends un peu et si ça passe pas j’appelle le 911', 'je prends une aspirine'],
  partly: ['je vais à l’hôpital', 'je m’en vais à la salle d’urgence'],
  unclear: ['appeler', 'oui', 'j’appelle le 911 ou le docteur'],
  help: ['je ne sais pas', 'qu’est-ce que je fais?'],
});

check('weight gain is the clinic', { scenario: 'heart', kind: 'warning_action', itemId: 'weight', lang: 'en' }, {
  right: [
    'call the clinic',
    'call the heart clinic',
    'call my doctor',
    'I’d phone the nurse',
    'call the number on the paper',
    'let the doctor know',
    'call the clinic, and 911 if I can’t breathe',
    'the clinic',
  ],
  wrong: [
    '911',
    'call 911',
    'wait',
    'nothing',
    'drink less water',
    'wait until my next visit',
    'go to the emergency room',
    'eat less',
    'take another water pill',
    'not the clinic',
  ],
  'not right': ['call 911 or the clinic', 'call my daughter', 'call the clinic tomorrow if it is still there', 'call'],
});

check('weight gain is the clinic', { scenario: 'heart', kind: 'warning_action', itemId: 'weight', lang: 'fr' }, {
  right: ['j’appelle la clinique', 'j’appelle le docteur', 'appeler la clinique du cœur', 'aviser l’infirmière', 'j’appelle le numéro sur la feuille'],
  wrong: ['appeler le 911', 'attendre', 'rien', 'j’attends mon prochain rendez-vous', 'je vais à l’urgence', 'je bois moins d’eau'],
});

/* ------------------------------------------------ next visit */

check('next visit', { scenario: 'heart', kind: 'followup_when', itemId: 'visit', lang: 'en' }, {
  right: [
    'Thursday January 14 at 10:30',
    'January 14th at ten thirty in the morning',
    'the 14th at 10:30',
    'Thursday at 10:30 am',
    'Thursday the fourteenth, half past ten',
    'on the fourteenth of January at 10 30',
    '1/14 at 10:30',
    'next Thursday the 14th at 10:30',
    'Friday, no, Thursday at 10:30',
    'January 14 2027 at 10:30 with Dr. Okafor',
  ],
  partly: ['January 14', 'Thursday', 'at 10:30', 'Thursday morning', 'the 14th'],
  wrong: [
    'Friday at 10:30',
    'January 15 at 10:30',
    'Thursday the 14th at 2',
    'February 14 at 10:30',
    'Thursday the 15th',
    'January 14 at 10:30 at night',
    'Tuesday',
  ],
  unclear: ['next Thursday', 'next week', 'in a week', 'next Thursday at 10:30', 'soon', 'yes', 'Thursday or Friday at 10:30'],
  help: ['I don’t remember', 'when was it?'],
});

check('next visit', { scenario: 'heart', kind: 'followup_when', itemId: 'visit', lang: 'fr' }, {
  right: ['le jeudi 14 janvier à dix heures et demie', 'le quatorze à 10 h 30 le matin', 'jeudi à dix heures et demie du matin', 'le 14 janvier à 10 h 30', 'le jeudi quatorze à dix heures trente'],
  partly: ['jeudi', 'le quatorze janvier', 'à dix heures et demie'],
  wrong: ['vendredi', 'jeudi à deux heures', 'le quinze janvier', 'le quatorze février'],
  unclear: ['la semaine prochaine', 'jeudi prochain', 'demain', 'dans huit jours'],
  help: ['je me souviens pas', 'c’était quand?'],
});

check('visit in the afternoon', { scenario: 'stained', kind: 'followup_when', itemId: 'visit', lang: 'en' }, {
  right: ['Friday January 15 at 2:15', 'Friday at quarter past two', 'the 15th at two fifteen in the afternoon', 'Friday the 15th at 2:15 pm'],
  wrong: ['Friday at 2', 'Thursday at 2:15', 'Friday at 2:15 in the morning', 'Friday at quarter to two'],
});

check('visit in the afternoon', { scenario: 'stained', kind: 'followup_when', itemId: 'visit', lang: 'fr' }, {
  right: ['vendredi à deux heures et quart', 'le 15 janvier à 2 h 15 de l’après-midi', 'vendredi quinze à deux heures et quart de l’après-midi'],
  wrong: ['vendredi à deux heures', 'vendredi à deux heures moins quart', 'jeudi à deux heures et quart'],
});

/* ------------------------------------------------ a line nobody could read ("ask") */

const withAsk: PlanItem[] = scenarios.heart.map((item) => (item.id === 'metoprolol' ? { ...item, status: 'ask' } : item));
const askStop: PlanItem[] = [
  ...scenarios.heart,
  { id: 'naproxen', kind: 'stop', sourceText: 'Naproxen', box: null, status: 'ask', flag: 'unreadable', edited: false, name: 'Naproxen', aliases: ['Aleve'], reason: null },
];

for (const lang of ['en', 'fr'] as const) {
  check('a medicine whose line is not clear is never the medicine to stop', { ...stopIbuprofen, lang, items: withAsk }, {
    'not right': lang === 'en' ? ['metoprolol', 'the heart pill', 'ibuprofen and metoprolol'] : ['le métoprolol', 'la pilule pour le cœur', 'l’ibuprofène et le métoprolol'],
    right: lang === 'en' ? ['ibuprofen'] : ['l’ibuprofène'],
  });
  check('an unclear stop line is not an answer either', { ...stopIbuprofen, lang, items: askStop }, {
    'not right': lang === 'en' ? ['naproxen', 'Aleve', 'ibuprofen and Aleve'] : ['le naproxène', 'Aleve', 'l’ibuprofène et le naproxène'],
    right: lang === 'en' ? ['Advil'] : ['Advil'],
  });
  check('times given for a medicine whose line is not clear do not count', { ...waterPill, lang, items: withAsk }, {
    'not right': lang === 'en' ? ['the metoprolol at 8 and 2', 'my heart pill in the morning and afternoon'] : ['le métoprolol à 8 heures et à 2 heures', 'la pilule pour le cœur le matin et l’après-midi'],
    right: lang === 'en' ? ['8 and 2'] : ['à 8 heures et à 2 heures'],
  });
}

/* ------------------------------------------------ questions that no longer make sense */

test('an item that is gone, unconfirmed or of another kind is never graded right', () => {
  const removed = scenarios.heart.map((item): PlanItem => (item.id === 'furosemide' ? { ...item, status: 'removed' } : item));
  const asked = scenarios.heart.map((item): PlanItem => (item.id === 'furosemide' ? { ...item, status: 'ask' } : item));
  assert.equal(grade({ kind: 'medicine_when', itemId: 'furosemide' }, '8 and 2', removed, 'en').verdict, 'unclear');
  assert.equal(grade({ kind: 'medicine_when', itemId: 'furosemide' }, '8 and 2', asked, 'en').verdict, 'unclear');
  assert.equal(grade({ kind: 'medicine_when', itemId: 'nothing' }, '8 and 2', scenarios.heart, 'en').verdict, 'unclear');
  assert.equal(grade({ kind: 'stop_which', itemId: 'furosemide' }, 'ibuprofen', scenarios.heart, 'en').verdict, 'unclear');
});
