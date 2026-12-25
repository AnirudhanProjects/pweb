/** One line of a plan in plain words, part by part, so a person can hold each part against the paper. */
import { formatCourse, formatDate, formatDose, formatTime, joinList, localize, medicineFullName } from '../../../../../shared/format.ts';
import type { Clinic, Lang, Localized, PlanItem } from '../../../../../shared/types.ts';
import { defineStrings } from '../../../lib/lang.tsx';
import type { IconName } from '../../../ui/Icon.tsx';

const strings = defineStrings(
  {
    amount: 'How much',
    when: 'When',
    food: 'Food',
    course: 'How long',
    change: 'Change',
    note: 'Your paper also says',
    also: 'Also sold as',
    why: 'Why',
    todo: 'What to do',
    who: 'With',
    where: 'Where',
    phone: 'Phone',
    each: (dose: string) => `${dose} each time`,
    asNeeded: 'Only when you need it',
    suggested: (times: string) => `${times}, suggested. Your paper gives no clock time.`,
    with: 'With food',
    without: 'Without food',
    new: 'New medicine',
    changed: 'Changed from before',
    same: 'Same as before',
    stop: (name: string) => `Stop taking ${name}`,
    call911: 'Call 911',
    callClinic: 'Call your clinic',
    callNamed: (name: string) => `Call the ${name}`,
    visit: 'Your next visit',
    at: (date: string, time: string) => `${date} at ${time}`,
  },
  {
    amount: 'Combien',
    when: 'Quand',
    food: 'Nourriture',
    course: 'Pendant combien de temps',
    change: 'Changement',
    note: 'Votre feuille dit aussi',
    also: 'Aussi vendu sous le nom',
    why: 'Pourquoi',
    todo: 'Quoi faire',
    who: 'Avec',
    where: 'Où',
    phone: 'Téléphone',
    each: (dose: string) => `${dose} chaque fois`,
    asNeeded: 'Seulement au besoin',
    suggested: (times: string) => `${times}, à titre de suggestion. Votre feuille ne donne pas d’heure.`,
    with: 'Avec nourriture',
    without: 'Sans nourriture',
    new: 'Nouveau médicament',
    changed: 'Changé depuis avant',
    same: 'Comme avant',
    stop: (name: string) => `Arrêtez de prendre ${name}`,
    call911: 'Appelez le 911',
    callClinic: 'Appelez votre clinique',
    callNamed: (name: string) => `Appelez ${name}`,
    visit: 'Votre prochain rendez-vous',
    at: (date: string, time: string) => `${date} à ${time}`,
  },
);

/** A part of the line. `null` value: the paper gives no clear answer here, which a person has to settle. */
export interface Fact {
  key: string;
  label: string;
  value: string | Localized | null;
}

export interface Plain {
  icon: IconName;
  /** Stop and danger are written with the red pen. */
  red: boolean;
  title: string | Localized;
  /** The short name people use, for example "water pill". */
  subtitle: string | Localized | null;
  facts: Fact[];
}

export function plainOf(item: PlanItem, lang: Lang, clinic: Clinic): Plain {
  const t = strings[lang];
  switch (item.kind) {
    case 'medicine': {
      const dose = formatDose(item.amount, item.unit, lang);
      const times = joinList(
        item.times.map((time) => formatTime(time, lang)),
        lang,
      );
      const when = item.asNeeded ? t.asNeeded : item.times.length === 0 ? null : item.timesFrom === 'suggested' ? t.suggested(times) : times;
      const facts: Fact[] = [
        { key: 'amount', label: t.amount, value: dose && t.each(dose) },
        { key: 'when', label: t.when, value: when },
      ];
      if (item.food) facts.push({ key: 'food', label: t.food, value: t[item.food] });
      const course = formatCourse(item, lang);
      if (course) facts.push({ key: 'course', label: t.course, value: course });
      if (item.change) facts.push({ key: 'change', label: t.change, value: t[item.change] });
      item.notes.forEach((note, i) => facts.push({ key: `note${i}`, label: t.note, value: note }));
      return { icon: 'pill', red: false, title: medicineFullName(item), subtitle: item.purpose, facts };
    }
    case 'stop': {
      const facts: Fact[] = [];
      if (item.aliases.length > 0) facts.push({ key: 'aliases', label: t.also, value: joinList(item.aliases, lang) });
      if (item.reason) facts.push({ key: 'reason', label: t.why, value: item.reason });
      return { icon: 'stop', red: true, title: t.stop(item.name), subtitle: null, facts };
    }
    case 'warning': {
      const call = item.action === 'call_911' ? t.call911 : clinic.name ? t.callNamed(clinic.name) : t.callClinic;
      const todo = item.action === 'call_clinic' && clinic.phone ? `${call}: ${clinic.phone}` : call;
      return { icon: item.action === 'call_911' ? 'warning' : 'phoneCall', red: item.action === 'call_911', title: item.sign, subtitle: null, facts: [{ key: 'todo', label: t.todo, value: todo }] };
    }
    case 'followup': {
      const date = item.date && formatDate(item.date, lang);
      const time = item.time && formatTime(item.time, lang);
      const when = date && time ? t.at(date, time) : (date ?? time);
      const facts: Fact[] = [
        { key: 'who', label: t.who, value: item.who },
        { key: 'when', label: t.when, value: when },
      ];
      if (item.place) facts.push({ key: 'place', label: t.where, value: item.place });
      if (item.phone) facts.push({ key: 'phone', label: t.phone, value: item.phone });
      return { icon: 'calendar', red: false, title: t.visit, subtitle: null, facts };
    }
    case 'care': {
      const facts: Fact[] =
        item.times.length > 0
          ? [
              {
                key: 'when',
                label: t.when,
                value: joinList(
                  item.times.map((time) => formatTime(time, lang)),
                  lang,
                ),
              },
            ]
          : [];
      return { icon: 'paper', red: false, title: item.text, subtitle: null, facts };
    }
  }
}

/** Facts a missing value leaves out are only worth showing when they block the line. */
export function shownFacts(plain: Plain, item: PlanItem): Fact[] {
  return plain.facts.filter((fact) => fact.value !== null || item.kind === 'medicine' || (item.kind === 'followup' && item.flag === 'missing_time'));
}

/** Words of a line for headings and lists, in the language on screen. */
export const wordsOf = (text: string | Localized, lang: Lang): string => (typeof text === 'string' ? text : localize(text, lang).text);
