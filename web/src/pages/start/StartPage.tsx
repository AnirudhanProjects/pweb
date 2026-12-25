import { defineStrings, useStrings } from '../../lib/lang.tsx';
import { Button } from '../../ui/controls.tsx';
import { Shell } from '../../ui/Shell.tsx';
import { SamplePaper } from './SamplePaper.tsx';
import './start.css';

const strings = defineStrings(
  {
    take: 'Take a photo of your hospital papers.',
    together: "We'll go through them together.",
    what: 'Check each line, hear it in English or Spanish, say it back, and keep the next step on your phone.',
  },
  {
    take: 'Tómele una foto a sus papeles del hospital.',
    together: 'Los repasamos juntos.',
    what: 'Revise cada línea, escúchela en español o en inglés, dígala con sus palabras y lleve el próximo paso en su teléfono.',
  },
);

export default function StartPage() {
  const t = useStrings(strings);
  return (
    <Shell>
      <main className="start" id="main" tabIndex={-1}>
        <SamplePaper />
        <div className="start-words">
          <h1>
            <span>{t.take}</span> <span>{t.together}</span>
          </h1>
          <p>{t.what}</p>
          <Button look="primary" icon="phone">
            Use my phone&rsquo;s camera
          </Button>
        </div>
      </main>
    </Shell>
  );
}
