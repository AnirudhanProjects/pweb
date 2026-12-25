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
    answersWhy: 'Made-up answers written to test the grading code, graded by it. The French ones are translations, so they are not an independent test.',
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
    title: 'Comment fonctionne CarryCare',
    lead: 'L’hôpital vous renvoie à la maison avec des papiers. CarryCare vous aide à les comprendre et à les garder avec vous.',
    rule: 'La seule règle',
    copies: 'Le lecteur copie.',
    confirms: 'La personne confirme.',
    decides: 'Un code ordinaire décide.',
    ruleWhy: 'Un modèle d’intelligence artificielle peut lire la photo, ou transformer des paroles en données simples. Il ne décide jamais si une réponse est bonne, n’écrit jamais ce que dit la voix et ne voit jamais la bonne réponse. Quand quelque chose n’est pas clair, l’application le dit et pose la question. Elle ne devine jamais et ne dit jamais qu’une chose est sans danger.',
    stepsTitle: 'Les quatre étapes',
    step1: 'Photographiez la feuille.',
    step1Why: 'Le lecteur copie chaque ligne imprimée et note d’où elle vient sur la photo.',
    step2: 'Vérifiez chaque ligne avec la photo.',
    step2Why: 'Chaque ligne montre sa place sur la feuille. Rien ne sert tant qu’une personne n’a pas dit que ça concorde. Une ligne que personne ne peut lire va sur une liste pour l’infirmière.',
    step3: 'Revoyez-le et redites-le dans vos mots.',
    step3Why: 'La voix explique le plan, puis pose quelques questions. Un code ordinaire compare chaque réponse aux lignes confirmées. Une mauvaise réponse reçoit la bonne, tirée de la feuille.',
    step4: 'Emportez-le dans votre téléphone.',
    step4Why: 'Une carte de portefeuille montre la prochaine étape et vibre quand c’est l’heure. L’écran verrouillé ne nomme jamais un médicament. La personne qui vous aide reçoit une page en lecture seule, sans la photo.',
    liveTitle: 'Ce qui fonctionne en ce moment',
    liveWhy: 'Chaque service a un remplaçant qui ne demande aucun compte\u00a0: toute l’application fonctionne sans clés. Voici ce que ce serveur utilise.',
    asking: 'Question au serveur.',
    live: 'En direct',
    standIn: 'Remplaçant',
    reader: 'Lire la photo',
    media: 'Garder et nettoyer la photo',
    voice: 'Parler et écouter',
    wallet: 'Carte de portefeuille',
    database: 'Base de données',
    claude: 'Claude, un modèle d’intelligence artificielle, copie les mots de la photo. Chaque plan indique si un deuxième lecteur les a vérifiés.',
    offline: 'Un lecteur de texte qui tourne sur ce serveur. Il ne demande aucun compte et se trompe davantage.',
    cloudinary: 'Cloudinary redresse et éclaircit la photo, puis la garde.',
    local: 'La photo est nettoyée et gardée sur ce serveur.',
    elevenlabs: 'ElevenLabs dit les lignes et transforme les réponses en texte.',
    browser: 'La voix du navigateur parle, et le navigateur écoute.',
    walletwallet: 'WalletWallet met une vraie carte dans Apple Wallet ou Google Wallet.',
    preview: 'Un dessin de la carte à l’écran, et une page web à sa place.',
    postgres: 'PostgreSQL.',
    embedded: 'Une petite base de données à l’intérieur du processus du serveur.',
    evalTitle: 'Ses résultats',
    evalNone: 'Le test n’a pas encore été lancé sur ce serveur.',
    evalWhen: (date: string) => `Dernière fois\u00a0: ${date}.`,
    answersTitle: 'Réponses dites',
    answersWhy: 'Des réponses inventées pour mettre à l’épreuve le code qui les note. Les réponses en français sont des traductions\u00a0: ce n’est donc pas un test indépendant.',
    correct: (n: number, total: number) => `${n} sur ${total} notées comme le ferait une personne`,
    falseAccepts: (n: number) => (n === 1 ? '1 fausse acceptation' : `${n} fausses acceptations`),
    falseRejects: (n: number) => (n === 1 ? '1 bonne réponse non acceptée' : `${n} bonnes réponses non acceptées`),
    askedAgain: (n: number) => (n === 1 ? '1 réponse redemandée parce qu’elle n’était pas claire' : `${n} réponses redemandées parce qu’elles n’étaient pas claires`),
    falseWhy: 'Une fausse acceptation, c’est une mauvaise réponse prise pour bonne. C’est l’erreur dangereuse\u00a0: quelqu’un rentrerait chez lui en croyant une consigne que sa feuille ne donne pas. Alors, quand le code n’est pas sûr, il redemande au lieu d’accepter.',
    misreadsTitle: 'Erreurs de lecture',
    misreadsWhy: 'Des erreurs glissées exprès dans la copie d’un lecteur, pour voir si le deuxième les signale.',
    caught: (n: number, planted: number) => `${n} erreurs signalées sur ${planted} glissées`,
    falseAlarms: (n: number, clean: number) => `${n} lignes correctes signalées à tort sur ${clean}`,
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
