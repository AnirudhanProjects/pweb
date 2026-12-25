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
    title: 'Revisar un frasco',
    intro: '¿Tiene dudas sobre una medicina? Tome una foto de la etiqueta y vea qué dice su papel sobre ella.',
    take: 'Tomar una foto de la etiqueta',
    another: 'Revisar otro frasco',
    retake: 'Tomar otra foto',
    retry: 'Probar otra vez con esa foto',
    reading: 'Leyendo la etiqueta.',
    photo: 'Su foto de la etiqueta',

    label: 'La etiqueta dice',
    paper: 'Su papel dice',
    amount: 'Cuánto',
    next: 'Próxima vez',
    when: 'Cuándo',
    why: 'Por qué',
    each: (dose: string) => `${dose} cada vez`,
    with: 'con comida',
    without: 'sin comida',
    asNeeded: 'Solo cuando la necesite',
    noMore: 'No quedan más horas en el plan',
    stopTaking: 'Deje de tomar',

    onPaper: 'Esta medicina está en su papel.',
    strengthUnclear: (strength: string) => `La dosis de la etiqueta no se veía bien. Su papel dice ${strength}. Antes de tomarla, revise que la etiqueta diga lo mismo.`,
    stop: 'Su papel dice que deje de tomar esta medicina.',
    different: 'No la tome todavía. La dosis de la etiqueta es distinta.',
    differentDo: 'Pregunte a su farmacéutico antes de tomarla.',
    ask: 'Pregunte antes de tomarla.',
    askWhy: 'Está en su papel, pero esa línea no estaba clara. En la farmacia o su enfermera le pueden decir cómo tomarla.',
    notOnPaper: 'Esta medicina no está en su papel.',
    notOnPaperDo: 'Eso no quiere decir que sea seguro tomarla. Pregunte primero a su farmacéutico.',
    unreadable: 'No se pudo leer esa etiqueta.',
    tipTurn: 'Gire el frasco hasta ver de frente el nombre de la medicina.',
    tipClose: 'Acérquese para que la etiqueta llene la foto.',
    tipLight: 'Busque buena luz, sin brillos sobre la etiqueta.',

    offline: 'No hay conexión y la etiqueta no se revisó. Su foto sigue aquí. Pruebe otra vez en un momento.',
    slow_down: 'Fueron muchas fotos en poco tiempo. Espere unos minutos y pruebe otra vez con esta.',
    failed: 'La etiqueta no se revisó. Su foto sigue aquí. Pruebe otra vez.',
    not_a_picture: 'Ese archivo no es una imagen. Elija una foto de la etiqueta.',
    too_small: 'Esa imagen es muy pequeña para leerla. Tome otra foto, más cerca de la etiqueta.',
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
