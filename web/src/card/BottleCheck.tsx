import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatCourse, formatDose, medicineFullName } from '../../../shared/format.ts';
import type { BottleResult, Lang, MedicineItem, PlanItem, StopItem } from '../../../shared/types.ts';
import { ApiFailure } from '../lib/api.ts';
import { defineStrings, useLang, useStrings } from '../lib/lang.tsx';
import type { PhotoProblem } from '../lib/photo.ts';
import { Button, Notice } from '../ui/controls.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { PhotoButton } from '../ui/PhotoButton.tsx';
import { sayWhen, useMinute } from './clock.ts';
import { Highlighted } from './Highlighted.tsx';
import { Said } from './Said.tsx';
import './bottle.css';

const strings = defineStrings(
  {
    title: 'Check a bottle',
    intro: 'Not sure about a medicine? Take a photo of its label and see what your paper says about it.',
    take: 'Take a photo of the label',
    another: 'Check another bottle',
    retake: 'Take another photo',
    retry: 'Try that photo again',
    reading: 'Reading the label.',
    photo: 'Your photo of the label',

    label: 'The label says',
    paper: 'Your paper says',
    amount: 'How much',
    next: 'Next time',
    when: 'When',
    why: 'Why',
    each: (dose: string) => `${dose} each time`,
    with: 'with food',
    without: 'without food',
    asNeeded: 'Only when you need it',
    noMore: 'No more times are planned',
    stopTaking: 'Stop taking',

    onPaper: 'This is on your paper.',
    strengthUnclear: (strength: string) => `The strength on the label was not clear. Your paper says ${strength}. Check that the label says the same before you take it.`,
    stop: 'Your paper says stop taking this.',
    different: 'Do not take this yet. The strength is different.',
    differentDo: 'Ask your pharmacist before you take it.',
    ask: 'Ask before you take this.',
    askWhy: 'It is on your paper, but that line was not clear. Your nurse or pharmacist can tell you how to take it.',
    notOnPaper: 'This is not on your paper.',
    notOnPaperDo: 'That does not mean it is safe to take. Ask your pharmacist first.',
    unreadable: 'That label could not be read.',
    tipTurn: 'Turn the bottle until the name of the medicine faces you.',
    tipClose: 'Move closer, so the label fills the photo.',
    tipLight: 'Find bright light, with no shine on the label.',

    offline: 'No connection, so the label was not checked. Your photo is still here. Try it again in a moment.',
    slow_down: 'That was a lot of photos in a short time. Wait a few minutes, then try this one again.',
    failed: 'The label was not checked. Your photo is still here. Try it again.',
    not_a_picture: 'That file is not a picture. Choose a photo of the label.',
    too_small: 'That picture is too small to read. Take a new photo, closer to the label.',
  },
  {
    title: 'Vérifier un flacon',
    intro: 'Un doute sur un médicament\u00a0? Prenez une photo de l’étiquette et voyez ce que dit votre feuille.',
    take: 'Photographier l’étiquette',
    another: 'Vérifier un autre flacon',
    retake: 'Prendre une autre photo',
    retry: 'Réessayer avec cette photo',
    reading: 'Lecture de l’étiquette.',
    photo: 'Votre photo de l’étiquette',

    label: 'L’étiquette dit',
    paper: 'Votre feuille dit',
    amount: 'Combien',
    next: 'Prochaine fois',
    when: 'Quand',
    why: 'Pourquoi',
    each: (dose: string) => `${dose} chaque fois`,
    with: 'avec nourriture',
    without: 'sans nourriture',
    asNeeded: 'Seulement au besoin',
    noMore: 'Il n’y a plus d’heures au plan',
    stopTaking: 'Arrêtez de prendre',

    onPaper: 'Ce médicament est sur votre feuille.',
    strengthUnclear: (strength: string) => `La force sur l’étiquette n’était pas lisible. Votre feuille dit ${strength}. Avant de le prendre, vérifiez que l’étiquette dit la même chose.`,
    stop: 'Votre feuille dit d’arrêter ce médicament.',
    different: 'Ne le prenez pas tout de suite. La force sur l’étiquette est différente.',
    differentDo: 'Demandez à votre pharmacien avant de le prendre.',
    ask: 'Posez la question avant de le prendre.',
    askWhy: 'Il est sur votre feuille, mais cette ligne n’était pas claire. La pharmacie ou votre infirmière peut vous dire comment le prendre.',
    notOnPaper: 'Ce médicament n’est pas sur votre feuille.',
    notOnPaperDo: 'Cela ne veut pas dire qu’il est sans danger. Demandez d’abord à votre pharmacien.',
    unreadable: 'Impossible de lire cette étiquette.',
    tipTurn: 'Tournez le flacon pour voir le nom du médicament de face.',
    tipClose: 'Approchez-vous pour que l’étiquette remplisse la photo.',
    tipLight: 'Trouvez un bon éclairage, sans reflet sur l’étiquette.',

    offline: 'Pas de connexion\u00a0: l’étiquette n’a pas été vérifiée. Votre photo est toujours là. Réessayez dans un moment.',
    slow_down: 'Trop de photos en peu de temps. Attendez quelques minutes et réessayez avec celle-ci.',
    failed: 'L’étiquette n’a pas été vérifiée. Votre photo est toujours là. Réessayez.',
    not_a_picture: 'Ce fichier n’est pas une image. Choisissez une photo de l’étiquette.',
    too_small: 'Cette image est trop petite pour être lue. Prenez une autre photo, plus près de l’étiquette.',
  },
);

type Problem = 'offline' | 'slow_down' | 'failed' | PhotoProblem['code'];

interface BottleCheckProps {
  check(photo: Blob): Promise<BottleResult>;
  items: PlanItem[];
  timezone: string;
}

/** "Check a bottle", heading included: a photo of a medicine label, held against the paper. */
export function BottleCheck({ check, items, timezone }: BottleCheckProps) {
  const t = useStrings(strings);
  const [shot, setShot] = useState<{ photo: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BottleResult | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => () => {
    if (shot) URL.revokeObjectURL(shot.url);
  }, [shot]);

  const read = async (photo: Blob) => {
    setBusy(true);
    setResult(null);
    setProblem(null);
    try {
      setResult(await check(photo));
    } catch (error) {
      const code = error instanceof ApiFailure ? error.code : '';
      setProblem(code === 'offline' || code === 'slow_down' ? code : 'failed');
    } finally {
      setBusy(false);
    }
  };

  const photoSent = problem === 'offline' || problem === 'slow_down' || problem === 'failed';

  return (
    <section className="bottle" aria-labelledby="bottle-title">
      <h2 id="bottle-title">{t.title}</h2>
      {!result && <p>{t.intro}</p>}
      {result && <Answer key={shot?.url} result={result} photoUrl={shot?.url ?? null} items={items} timezone={timezone} />}
      <p role="status" className={busy ? undefined : 'visually-hidden'}>
        {busy && t.reading}
      </p>
      {problem && <Notice tone="problem">{t[problem]}</Notice>}
      <div className="bottle-actions">
        {photoSent && shot && (
          <Button icon="repeat" onClick={() => void read(shot.photo)}>
            {t.retry}
          </Button>
        )}
        <PhotoButton
          camera
          busy={busy}
          onPhoto={(photo) => {
            setShot({ photo, url: URL.createObjectURL(photo) });
            void read(photo);
          }}
          onProblem={(code) => {
            setResult(null);
            setProblem(code);
          }}
        >
          {!result ? t.take : result.verdict === 'unreadable' ? t.retake : t.another}
        </PhotoButton>
      </div>
    </section>
  );
}

interface AnswerProps {
  result: BottleResult;
  photoUrl: string | null;
  items: PlanItem[];
  timezone: string;
}

/** One big answer first, then the label and the paper one above the other. */
function Answer({ result, photoUrl, items, timezone }: AnswerProps) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const now = useMinute();
  const slip = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    slip.current?.scrollIntoView({ block: 'nearest' });
    heading.current?.focus({ preventScroll: true });
  }, []);

  const item = items.find((one) => one.id === result.itemId);
  const label = [result.labelName, result.labelStrength].filter(Boolean).join(' ');
  const { icon, title, redPen } = headline(result, t);

  return (
    <div className="bottle-answer" ref={slip} data-red={redPen || undefined}>
      <h3 ref={heading} tabIndex={-1}>
        <Icon name={icon} size={34} />
        <span>{title}</span>
      </h3>

      <div>
        {photoUrl && <img src={photoUrl} alt={t.photo} />}
        <dl>
          {label && <Row name={t.label}>{label}</Row>}
          {item?.kind === 'medicine' && <OnPaper item={item} result={result} lang={lang} when={result.nextDueAt && sayWhen(result.nextDueAt, now, timezone, lang)} />}
          {item?.kind === 'stop' && <Stopped item={item} />}
        </dl>
      </div>

      {result.strengthMismatch && <p className="bottle-do">{t.differentDo}</p>}
      {result.verdict === 'take' && !result.strengthMismatch && item?.kind === 'medicine' && item.strength && !result.labelStrength && (
        <p className="bottle-do">{t.strengthUnclear(item.strength)}</p>
      )}
      {result.verdict === 'ask' && <p className="bottle-do">{t.askWhy}</p>}
      {result.verdict === 'not_on_paper' && <p className="bottle-do">{t.notOnPaperDo}</p>}
      {result.verdict === 'unreadable' && (
        <ul>
          <li>{t.tipTurn}</li>
          <li>{t.tipClose}</li>
          <li>{t.tipLight}</li>
        </ul>
      )}
    </div>
  );
}

function headline(result: BottleResult, t: (typeof strings)[Lang]): { icon: IconName; title: string; redPen: boolean } {
  if (result.verdict === 'stop') return { icon: 'stop', title: t.stop, redPen: true };
  if (result.strengthMismatch) return { icon: 'warning', title: t.different, redPen: true };
  if (result.verdict === 'take') return { icon: 'paper', title: t.onPaper, redPen: false };
  if (result.verdict === 'ask') return { icon: 'help', title: t.ask, redPen: false };
  if (result.verdict === 'not_on_paper') return { icon: 'help', title: t.notOnPaper, redPen: false };
  return { icon: 'camera', title: t.unreadable, redPen: false };
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** What the paper says about this medicine. How to take it is left out unless the label matched. */
function OnPaper({ item, result, lang, when }: { item: MedicineItem; result: BottleResult; lang: Lang; when: string | null }) {
  const t = useStrings(strings);
  const dose = formatDose(item.amount, item.unit, lang);
  const how = [dose && t.each(dose), item.food && t[item.food], formatCourse(item, lang)].filter(Boolean).join(', ');
  return (
    <>
      <Row name={t.paper}>
        <Highlighted>{medicineFullName(item)}</Highlighted>
      </Row>
      {result.verdict === 'take' && !result.strengthMismatch && (
        <>
          {how && <Row name={t.amount}>{how}</Row>}
          <Row name={item.asNeeded ? t.when : t.next}>{item.asNeeded ? t.asNeeded : (when ?? t.noMore)}</Row>
          {item.notes.map((note) => (
            <Row key={note.en} name={t.paper}>
              <Said text={note} />
            </Row>
          ))}
        </>
      )}
    </>
  );
}

function Stopped({ item }: { item: StopItem }) {
  const t = useStrings(strings);
  const names = item.aliases.length > 0 ? `${item.name} (${item.aliases.join(', ')})` : item.name;
  return (
    <>
      <Row name={t.paper}>
        {t.stopTaking} <Highlighted>{names}</Highlighted>
      </Row>
      {item.reason && (
        <Row name={t.why}>
          <Said text={item.reason} />
        </Row>
      )}
    </>
  );
}
