import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlanView, QuestionView } from '../../../../../shared/types.ts';
import { ApiFailure } from '../../../lib/api.ts';
import { useHeadingFocus } from '../../../lib/focus.ts';
import { defineStrings, useLang, useStrings } from '../../../lib/lang.tsx';
import { Button, Field, Notice } from '../../../ui/controls.tsx';
import { useActiveItem } from '../../../ui/Desk.tsx';
import { Icon } from '../../../ui/Icon.tsx';
import { useVoice, type VoiceControls } from '../../../voice/useVoice.ts';
import { problemText } from '../check/problems.ts';
import { usePlan } from '../context.ts';
import { cuesOf, heardAtOpening, type Cue } from './cues.ts';
import { Level } from './Level.tsx';
import './talk.css';

const strings = defineStrings(
  {
    startTitle: 'Let’s go through your paper out loud',
    startWhy: 'You will hear your plan in plain words. Then a few questions ask you to say it back in your own words. That shows what is still unclear, so a nurse can help today.',
    start: 'Start',
    wordsOnly: 'Words only, no sound',
    pause: 'Pause',
    goOn: 'Go on',
    again: 'Say that again',
    getting: 'Getting ready',
    answerVoice: 'Answer out loud',
    done: 'I’m done talking',
    stopListening: 'Stop listening',
    listening: 'Listening. Say it in your own words.',
    writing: 'Writing down what you said.',
    typeOr: 'Or type your answer',
    type: 'Type your answer',
    send: 'Send my answer',
    empty: 'Type your answer first.',
    notSure: 'I’m not sure',
    notSureWords: 'I don’t know',
    call911: 'Call 911',
    callClinic: 'Call the clinic',
    youSaid: 'You said:',
    checking: 'Checking your answer against your paper.',
    question: (n: number, of: number) => `Question ${n} of ${of}`,
    finish: 'Finish early',
    finishWhy: 'Any question you skip goes on your list to ask the nurse.',
    leave: 'See my plan',
    endTitle: 'That is all the questions',
    mic_blocked: 'The microphone is turned off for this page. You can type your answer instead.',
    mic_missing: 'No microphone was found. You can type your answer instead.',
    needs_https: 'Answering out loud needs a secure connection. You can type your answer instead.',
    no_speech: 'Nothing was heard. Try again a little closer to the screen, or type your answer.',
    not_supported: 'This browser cannot listen. You can type your answer instead.',
  },
  {
    startTitle: 'Revoyons votre feuille à voix haute',
    startWhy: 'Vous allez entendre votre plan en mots simples. Ensuite, des questions vous demandent de le redire dans vos mots. On voit ainsi ce qui n’est pas clair, pour qu’une infirmière vous aide aujourd’hui.',
    start: 'Commencer',
    wordsOnly: 'Texte seulement, sans son',
    pause: 'Pause',
    goOn: 'Continuer',
    again: 'Redire',
    getting: 'Préparation',
    answerVoice: 'Répondre à voix haute',
    done: 'J’ai fini de parler',
    stopListening: 'Arrêter l’écoute',
    listening: 'J’écoute. Dites-le dans vos mots.',
    writing: 'Transcription de vos paroles.',
    typeOr: 'Ou écrivez votre réponse',
    type: 'Écrivez votre réponse',
    send: 'Envoyer ma réponse',
    empty: 'Écrivez d’abord votre réponse.',
    notSure: 'Je ne suis pas sûr',
    notSureWords: 'Je ne sais pas',
    call911: 'Appeler le 911',
    callClinic: 'Appeler la clinique',
    youSaid: 'Vous avez dit\u00a0:',
    checking: 'Vérification de votre réponse avec votre feuille.',
    question: (n: number, of: number) => `Question ${n} sur ${of}`,
    finish: 'Terminer maintenant',
    finishWhy: 'Les questions passées vont sur votre liste pour l’infirmière.',
    leave: 'Voir mon plan',
    endTitle: 'C’étaient toutes les questions',
    mic_blocked: 'Le micro est désactivé pour cette page. Vous pouvez écrire votre réponse.',
    mic_missing: 'Aucun micro trouvé. Vous pouvez écrire votre réponse.',
    needs_https: 'Pour répondre à voix haute, il faut une connexion sécurisée. Vous pouvez écrire votre réponse.',
    no_speech: 'Rien n’a été entendu. Réessayez un peu plus près de l’écran, ou écrivez votre réponse.',
    not_supported: 'Ce navigateur ne peut pas écouter. Vous pouvez écrire votre réponse.',
  },
);

/**
 * start:   waiting for a tap, because phones only allow sound after one
 * saying:  the voice is speaking
 * paused:  stopped partway, by the person or by a change of language
 * answer:  the question is waiting for an answer
 * sending: the answer is being checked
 * end:     the closing words have been said
 */
type Phase = 'start' | 'saying' | 'paused' | 'answer' | 'sending' | 'end';

/** Explains the paper out loud, asks for it back, and tells what did not land. The server decides every answer. */
export function TalkScreen() {
  const t = useStrings(strings);
  const { lang } = useLang();
  const { plan, api, act, ownerToken, leaveTalk } = usePlan();
  const [muted, setMuted] = useState(false);
  const voice = useVoice({ planId: plan.id, ownerToken, lang: plan.lang, muted });
  const { say, listen, stop, unlock } = voice;

  const [phase, setPhase] = useState<Phase>('start');
  const [now, setNow] = useState<Cue | null>(null);
  const [said, setSaid] = useState<Cue[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  useActiveItem(activeId);

  /** Lines said to the end. Kept outside React so that a newer turn never reads an old copy. */
  const heard = useRef<Set<string> | null>(null);
  /** Goes up whenever the person does something, so a turn they interrupted does not carry on. */
  const turn = useRef(0);
  const latest = useRef(plan);
  useEffect(() => {
    latest.current = plan;
  });

  const talk = plan.teachback;
  const question = talk?.questions.find((q) => q.id === talk.current) ?? null;
  // While a reply plays, the transcript stays with the question it answers.
  const shownQuestion = talk?.questions.find((q) => q.id === (now?.questionId ?? talk.current)) ?? question;

  const run = useCallback(
    async (view: PlanView) => {
      const talking = view.teachback;
      if (!talking) return;
      heard.current ??= heardAtOpening(talking);
      const known = heard.current;
      const mine = ++turn.current;
      const todo = cuesOf(talking).filter((cue) => !known.has(cue.key));
      if (todo.length > 0) {
        setSaid(todo);
        setPhase('saying');
        const result = await say(
          todo.map((cue) => cue.line),
          (_line, index) => {
            for (const cue of todo.slice(0, index)) known.add(cue.key);
            const cue = todo[index]!;
            setNow(cue);
            setActiveId(cue.prompt ? null : cue.line.itemId);
          },
        );
        if (turn.current !== mine) return;
        if (result === 'stopped') {
          setPhase('paused');
          return;
        }
        for (const cue of todo) known.add(cue.key);
      }
      const after = latest.current.teachback ?? talking;
      setNow(null);
      setActiveId(null);
      setPhase(after.current ? 'answer' : after.closing ? 'end' : 'paused');
    },
    [say],
  );

  const begin = () => {
    unlock();
    void run(latest.current);
  };

  const pause = () => {
    turn.current++;
    stop();
    setPhase('paused');
  };

  const again = () => {
    for (const cue of said) heard.current?.delete(cue.key);
    begin();
  };

  const send = async (words: string, via: 'voice' | 'text' | 'button') => {
    if (!question) return;
    turn.current++;
    stop();
    setFailure(null);
    setSent(words);
    setPhase('sending');
    try {
      const next = await act(() => api.answer(question.id, words, via));
      setSent(null);
      await run(next);
    } catch (error) {
      setFailure(error instanceof ApiFailure ? error : new ApiFailure(0, 'unknown', 'Something went wrong.'));
      setPhase('answer');
    }
  };

  const speak = async () => {
    // Nothing may be awaited before listening starts: Safari only listens inside the tap itself.
    turn.current++;
    setFailure(null);
    const words = await listen();
    if (words) await send(words, 'voice');
  };

  const finishEarly = async () => {
    turn.current++;
    stop();
    setFailure(null);
    setPhase('sending');
    try {
      await run(await act(() => api.finishEarly()));
    } catch (error) {
      setFailure(error instanceof ApiFailure ? error : new ApiFailure(0, 'unknown', 'Something went wrong.'));
      setPhase('paused');
    }
  };

  const leave = () => {
    turn.current++;
    stop();
    leaveTalk();
  };

  const asking = phase === 'answer' || phase === 'sending';
  const caption = now?.line.text ?? said[0]?.line.text ?? t.getting;
  const title = phase === 'start' ? t.startTitle : asking && question ? question.prompt.text : phase === 'end' ? (talk?.closing?.[0]?.text ?? t.endTitle) : caption;
  const heading = useHeadingFocus(`${phase}:${phase === 'saying' ? '' : title}`);
  const total = talk?.questions.length ?? 0;
  const number = question ? (talk?.questions.indexOf(question) ?? 0) + 1 : 0;

  if (!talk) return null;

  return (
    <section className="talk" aria-labelledby="talk-title">
      <h1 id="talk-title" ref={heading} tabIndex={-1} aria-live={phase === 'saying' ? 'polite' : undefined} data-speaking={phase === 'saying' || undefined}>
        {title}
      </h1>

      {phase === 'start' && (
        <>
          <p>{t.startWhy}</p>
          <div className="talk-buttons">
            <Button look="primary" icon="play" onClick={begin}>
              {t.start}
            </Button>
          </div>
        </>
      )}

      {phase === 'end' && talk.closing && (
        <>
          {talk.closing.slice(1).map((line) => (
            <p key={line.id} className="talk-closing">
              {line.text}
            </p>
          ))}
          <div className="talk-buttons">
            <Button look="primary" icon="arrowRight" onClick={leave}>
              {t.leave}
            </Button>
            <Button look="quiet" icon="repeat" onClick={again}>
              {t.again}
            </Button>
          </div>
        </>
      )}

      {shownQuestion && phase !== 'start' && phase !== 'end' && <Transcript question={shownQuestion} sent={sent} />}

      {phase === 'sending' && (
        <p role="status" className="talk-status">
          {t.checking}
        </p>
      )}

      {phase === 'answer' && question && <Answering key={`${question.id}:${question.attempts.length}`} question={question} voice={voice} onSpeak={() => void speak()} onSend={(words, via) => void send(words, via)} />}

      {phase === 'answer' && said.length > 0 && (
        <div className="talk-buttons">
          <Button look="quiet" icon="repeat" onClick={again}>
            {t.again}
          </Button>
        </div>
      )}

      {failure && <Notice tone="problem">{problemText(failure, lang)}</Notice>}

      {(phase === 'saying' || phase === 'paused') && (
        <div className="talk-buttons">
          {phase === 'saying' ? (
            <Button icon="pause" onClick={pause}>
              {t.pause}
            </Button>
          ) : (
            <Button look="primary" icon="play" onClick={begin}>
              {t.goOn}
            </Button>
          )}
          {said.length > 0 && (
            <Button look="quiet" icon="repeat" onClick={again}>
              {t.again}
            </Button>
          )}
        </div>
      )}

      <div className="talk-foot">
        <label className="talk-mute">
          <input type="checkbox" checked={muted} onChange={(event) => setMuted(event.target.checked)} />
          <Icon name={muted ? 'soundOff' : 'sound'} />
          <span>{t.wordsOnly}</span>
        </label>
        {phase !== 'start' && phase !== 'end' && (
          <div>
            {question && <p className="numerals">{t.question(number, total)}</p>}
            <Button look="quiet" icon="close" disabled={phase === 'sending'} onClick={() => void finishEarly()}>
              {t.finish}
            </Button>
            <p>{t.finishWhy}</p>
          </div>
        )}
      </div>
    </section>
  );
}

/** What the person said to this question, and what the voice said back. */
function Transcript({ question, sent }: { question: QuestionView; sent: string | null }) {
  const t = useStrings(strings);
  if (question.attempts.length === 0 && !sent) return null;
  return (
    <ol className="talk-transcript">
      {question.attempts.map((attempt, i) => (
        <li key={i}>
          <p className="talk-heard">
            <span>{t.youSaid}</span> “{attempt.heard}”
          </p>
          {attempt.reply.map((line) => (
            <p key={line.id}>{line.text}</p>
          ))}
        </li>
      ))}
      {sent && (
        <li>
          <p className="talk-heard">
            <span>{t.youSaid}</span> “{sent}”
          </p>
        </li>
      )}
    </ol>
  );
}

interface AnsweringProps {
  question: QuestionView;
  voice: VoiceControls;
  onSpeak(): void;
  onSend(words: string, via: 'voice' | 'text' | 'button'): void;
}

/** Out loud, typed, or for a warning sign one of the two things a person can do. */
function Answering({ question, voice, onSpeak, onSend }: AnsweringProps) {
  const t = useStrings(strings);
  const [typed, setTyped] = useState('');
  const [empty, setEmpty] = useState(false);
  const listening = voice.state === 'listening';
  const writing = voice.state === 'thinking';

  return (
    <div className="talk-answer">
      {voice.canListen && (
        <div className="talk-buttons">
          {listening ? (
            <>
              <Level level={voice.level} />
              <Button look="primary" icon="check" onClick={voice.finishListening}>
                {t.done}
              </Button>
              <Button look="quiet" icon="close" onClick={voice.stop}>
                {t.stopListening}
              </Button>
            </>
          ) : (
            <Button look="primary" icon="mic" busy={writing} onClick={onSpeak}>
              {t.answerVoice}
            </Button>
          )}
        </div>
      )}
      <p role="status" className="talk-status">
        {listening ? t.listening : writing ? t.writing : ''}
      </p>
      {voice.problem && !listening && <Notice>{t[voice.problem]}</Notice>}

      {question.kind === 'warning_action' && (
        <div className="talk-buttons">
          <Button icon="phoneCall" onClick={() => onSend(t.call911, 'button')}>
            {t.call911}
          </Button>
          <Button icon="phoneCall" onClick={() => onSend(t.callClinic, 'button')}>
            {t.callClinic}
          </Button>
        </div>
      )}

      <form
        className="talk-type"
        onSubmit={(event) => {
          event.preventDefault();
          const words = typed.trim();
          if (!words) {
            setEmpty(true);
            return;
          }
          onSend(words, 'text');
        }}
      >
        <Field
          label={voice.canListen ? t.typeOr : t.type}
          value={typed}
          maxLength={500}
          problem={empty ? t.empty : null}
          onChange={(event) => {
            setTyped(event.target.value);
            setEmpty(false);
          }}
        />
        <div className="talk-buttons">
          <Button type="submit" look={voice.canListen ? 'secondary' : 'primary'} icon="keyboard">
            {t.send}
          </Button>
          <Button look="quiet" icon="help" onClick={() => onSend(t.notSureWords, 'button')}>
            {t.notSure}
          </Button>
        </div>
      </form>
    </div>
  );
}
