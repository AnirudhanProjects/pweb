import { formatDate } from '../../../../shared/format.ts';
import type { AppStatus, EvalSummary } from '../../../../shared/types.ts';
import { defineStrings, useLang, useStrings } from '../../lib/lang.tsx';
import { useStatus } from '../../lib/live.ts';
import { Icon, type IconName } from '../../ui/Icon.tsx';
import { Shell } from '../../ui/Shell.tsx';
import './how.css';

const strings = defineStrings(
  {
    title: 'How CarryCare works',
    lead: 'A hospital sends you home with papers. CarryCare helps you understand them and keep them with you.',
    rule: 'The one rule',
    copies: 'The reader copies.',
    confirms: 'The person confirms.',
    decides: 'Ordinary code decides.',
    ruleWhy: 'An AI model may read the photo, or turn spoken words into plain facts. It never decides whether an answer is right, never writes what the voice says, and never sees the right answer. When something is unclear, the app says so and asks. It never guesses and never says something is safe.',
    stepsTitle: 'The four steps',
    step1: 'Photograph the paper.',
    step1Why: 'The reader copies each printed line and marks where on the photo it came from.',
    step2: 'Check each line against the photo.',
    step2Why: 'Every line points at its spot on the paper. Nothing is used until a person says it matches. A line nobody can read goes on a list to ask the nurse.',
    step3: 'Talk it through and say it back.',
    step3Why: 'The voice explains the plan, then asks a few questions. Plain code compares each answer with the confirmed lines. A wrong answer gets the right one, tied to the paper.',
    step4: 'Carry it on a phone.',
    step4Why: 'A wallet card shows the next step and buzzes when it is time. The lock screen never names a medicine. A helper gets a read-only page, without the photo.',
    liveTitle: 'What is running right now',
    liveWhy: 'Every service has a stand-in that needs no account, so the whole app works without keys. This is what this server is using.',
    asking: 'Asking the server.',
    live: 'Live',
    standIn: 'Stand-in',
    reader: 'Reading the photo',
    media: 'Storing and cleaning the photo',
    voice: 'Speaking and listening',
    wallet: 'Wallet card',
    database: 'Database',
    claude: 'Claude, an AI model, copies the words from the photo. Each plan says whether a second reader checked them.',
    offline: 'A text reader that runs on this server. It needs no account, and makes more mistakes.',
    cloudinary: 'Cloudinary straightens and sharpens the photo, and keeps it.',
    local: 'The photo is cleaned and kept on this server.',
    elevenlabs: 'ElevenLabs speaks the lines and turns answers into words.',
    browser: 'The browser’s own voice speaks, and the browser listens.',
    walletwallet: 'WalletWallet puts a real card in Apple or Google Wallet.',
    preview: 'A picture of the card on screen, and a web page in its place.',
    postgres: 'PostgreSQL.',
    embedded: 'A small database inside the server process.',
    evalTitle: 'How well it does',
    evalNone: 'The test set has not been run on this server yet.',
    evalWhen: (date: string) => `Last run on ${date}.`,
    answersTitle: 'Spoken answers',
    answersWhy: 'Answers written by people who never saw the grading code, graded by it.',
    correct: (n: number, total: number) => `${n} of ${total} graded the way a person would`,
    falseAccepts: (n: number) => (n === 1 ? '1 false accept' : `${n} false accepts`),
    falseRejects: (n: number) => (n === 1 ? '1 right answer not accepted' : `${n} right answers not accepted`),
    askedAgain: (n: number) => (n === 1 ? '1 answer asked again because it was unclear' : `${n} answers asked again because they were unclear`),
    falseWhy: 'A false accept is a wrong answer taken as right. It is the dangerous mistake: someone would go home believing an instruction their paper does not give. So when the grader is not sure, it asks again instead of accepting.',
    misreadsTitle: 'Misreadings',
    misreadsWhy: 'Mistakes planted in a reader’s copy of the paper, to see whether the second reader flags them.',
    caught: (n: number, planted: number) => `${n} of ${planted} planted mistakes flagged`,
    falseAlarms: (n: number, clean: number) => `${n} of ${clean} correct lines flagged by mistake`,
  },
  {
    title: 'Cómo funciona CarryCare',
    lead: 'Un hospital le manda a casa con papeles. CarryCare le ayuda a entenderlos y a llevarlos con usted.',
    rule: 'La única regla',
    copies: 'El lector copia.',
    confirms: 'La persona confirma.',
    decides: 'Un código común decide.',
    ruleWhy: 'Un modelo de inteligencia artificial puede leer la foto, o convertir palabras dichas en datos sencillos. Nunca decide si una respuesta está bien, nunca escribe lo que dice la voz y nunca ve la respuesta correcta. Cuando algo no está claro, la aplicación lo dice y pregunta. Nunca adivina y nunca dice que algo es seguro.',
    stepsTitle: 'Los cuatro pasos',
    step1: 'Tómele una foto al papel.',
    step1Why: 'El lector copia cada línea impresa y marca de qué parte de la foto salió.',
    step2: 'Revise cada línea con la foto.',
    step2Why: 'Cada línea señala su lugar en el papel. Nada se usa hasta que una persona dice que coincide. Una línea que nadie puede leer va en una lista para preguntar a la enfermera.',
    step3: 'Repáselo y dígalo con sus palabras.',
    step3Why: 'La voz explica el plan y luego hace unas preguntas. Un código común compara cada respuesta con las líneas confirmadas. Una respuesta equivocada recibe la correcta, ligada al papel.',
    step4: 'Llévelo en el teléfono.',
    step4Why: 'Una tarjeta de billetera muestra el próximo paso y vibra cuando es la hora. La pantalla bloqueada nunca dice el nombre de una medicina. Quien le ayuda recibe una página solo para leer, sin la foto.',
    liveTitle: 'Qué está funcionando ahora',
    liveWhy: 'Cada servicio tiene un sustituto que no necesita cuenta, así que toda la aplicación funciona sin claves. Esto es lo que usa este servidor.',
    asking: 'Preguntando al servidor.',
    live: 'En vivo',
    standIn: 'Sustituto',
    reader: 'Leer la foto',
    media: 'Guardar y limpiar la foto',
    voice: 'Hablar y escuchar',
    wallet: 'Tarjeta de billetera',
    database: 'Base de datos',
    claude: 'Claude, un modelo de inteligencia artificial, copia las palabras de la foto. Cada plan dice si un segundo lector las revisó.',
    offline: 'Un lector de texto que funciona en este servidor. No necesita cuenta y se equivoca más.',
    cloudinary: 'Cloudinary endereza y aclara la foto, y la guarda.',
    local: 'La foto se limpia y se guarda en este servidor.',
    elevenlabs: 'ElevenLabs dice las líneas y convierte las respuestas en palabras.',
    browser: 'Habla la voz del propio navegador, y el navegador escucha.',
    walletwallet: 'WalletWallet pone una tarjeta real en Apple Wallet o Google Wallet.',
    preview: 'Un dibujo de la tarjeta en pantalla, y una página web en su lugar.',
    postgres: 'PostgreSQL.',
    embedded: 'Una base de datos pequeña dentro del proceso del servidor.',
    evalTitle: 'Qué tan bien funciona',
    evalNone: 'Todavía no se ha corrido la prueba en este servidor.',
    evalWhen: (date: string) => `Última vez: ${date}.`,
    answersTitle: 'Respuestas dichas',
    answersWhy: 'Respuestas escritas por personas que nunca vieron el código que califica, calificadas por ese código.',
    correct: (n: number, total: number) => `${n} de ${total} calificadas como lo haría una persona`,
    falseAccepts: (n: number) => (n === 1 ? '1 aceptación falsa' : `${n} aceptaciones falsas`),
    falseRejects: (n: number) => (n === 1 ? '1 respuesta correcta no aceptada' : `${n} respuestas correctas no aceptadas`),
    askedAgain: (n: number) => (n === 1 ? '1 respuesta preguntada otra vez por no estar clara' : `${n} respuestas preguntadas otra vez por no estar claras`),
    falseWhy: 'Una aceptación falsa es una respuesta equivocada tomada como correcta. Es el error peligroso: alguien se iría a casa creyendo una instrucción que su papel no da. Por eso, cuando el código no está seguro, pregunta otra vez en vez de aceptar.',
    misreadsTitle: 'Errores de lectura',
    misreadsWhy: 'Errores puestos a propósito en la copia de un lector, para ver si el segundo lector los marca.',
    caught: (n: number, planted: number) => `${n} de ${planted} errores puestos fueron marcados`,
    falseAlarms: (n: number, clean: number) => `${n} de ${clean} líneas correctas marcadas por error`,
  },
);

type Words = (typeof strings)['en'];
type Service = Exclude<keyof AppStatus, 'samples' | 'evaluation'>;

const SERVICES: { key: Service; icon: IconName; live: string }[] = [
  { key: 'reader', icon: 'paper', live: 'claude' },
  { key: 'media', icon: 'picture', live: 'cloudinary' },
  { key: 'voice', icon: 'sound', live: 'elevenlabs' },
  { key: 'wallet', icon: 'card', live: 'walletwallet' },
  { key: 'database', icon: 'copy', live: 'postgres' },
];

/** For judges and the curious: the idea, the parts that are live, and the numbers. */
export default function HowPage() {
  const t = useStrings(strings);
  const status = useStatus();
  const steps = [
    [t.step1, t.step1Why],
    [t.step2, t.step2Why],
    [t.step3, t.step3Why],
    [t.step4, t.step4Why],
  ] as const;

  return (
    <Shell>
      <main className="how" id="main" tabIndex={-1}>
        <h1>{t.title}</h1>
        <p className="how-lead">{t.lead}</p>

        <section className="how-rule" aria-labelledby="rule-title">
          <h2 id="rule-title">{t.rule}</h2>
          <p className="how-motto">
            <span>{t.copies}</span> <span>{t.confirms}</span> <span>{t.decides}</span>
          </p>
          <p>{t.ruleWhy}</p>
        </section>

        <section className="how-section" aria-labelledby="steps-title">
          <h2 id="steps-title">{t.stepsTitle}</h2>
          <ol className="how-steps">
            {steps.map(([step, why], i) => (
              <li key={step}>
                <span className="how-count numerals" aria-hidden="true">
                  {i + 1}
                </span>
                <p>
                  <strong>{step}</strong> {why}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section className="how-section" aria-labelledby="live-title">
          <h2 id="live-title">{t.liveTitle}</h2>
          <p>{t.liveWhy}</p>
          {status ? <Services status={status} t={t} /> : <p role="status">{t.asking}</p>}
        </section>

        <section className="how-section" aria-labelledby="eval-title">
          <h2 id="eval-title">{t.evalTitle}</h2>
          {!status ? <p>{t.asking}</p> : status.evaluation ? <Evaluation summary={status.evaluation} t={t} /> : <p>{t.evalNone}</p>}
        </section>
      </main>
    </Shell>
  );
}

function Services({ status, t }: { status: AppStatus; t: Words }) {
  return (
    <ul className="how-services">
      {SERVICES.map(({ key, icon, live }) => {
        const running = status[key];
        const isLive = running === live;
        return (
          <li key={key} data-live={isLive || undefined}>
            <Icon name={icon} />
            <div>
              <p>
                <strong>{t[key]}</strong> <span className="how-badge">{isLive ? t.live : t.standIn}</span>
              </p>
              <p>{t[running]}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Evaluation({ summary, t }: { summary: EvalSummary; t: Words }) {
  const { lang } = useLang();
  const { answers, misreads } = summary;
  return (
    <>
      <p>{t.evalWhen(formatDate(summary.ranAt.slice(0, 10), lang))}</p>
      <div className="how-numbers">
        <section aria-labelledby="answers-title">
          <h3 id="answers-title">{t.answersTitle}</h3>
          <p>{t.answersWhy}</p>
          <ul className="numerals">
            <li>{t.correct(answers.correct, answers.total)}</li>
            <li data-danger={answers.falseAccepts > 0 || undefined}>
              {answers.falseAccepts > 0 && <Icon name="warning" size={20} />}
              <strong>{t.falseAccepts(answers.falseAccepts)}</strong>
            </li>
            <li>{t.falseRejects(answers.falseRejects)}</li>
            <li>{t.askedAgain(answers.askedAgain)}</li>
          </ul>
          <p>{t.falseWhy}</p>
        </section>
        <section aria-labelledby="misreads-title">
          <h3 id="misreads-title">{t.misreadsTitle}</h3>
          <p>{t.misreadsWhy}</p>
          <ul className="numerals">
            <li>{t.caught(misreads.caught, misreads.planted)}</li>
            <li>{t.falseAlarms(misreads.falseAlarms, misreads.cleanItems)}</li>
          </ul>
        </section>
      </div>
    </>
  );
}
