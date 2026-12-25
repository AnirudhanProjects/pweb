import type { Clinic, Localized, PlanItem } from '../../../../../shared/types.ts';
import { Highlighted } from '../../../card/Highlighted.tsx';
import { Said } from '../../../card/Said.tsx';
import { defineStrings, useLang, useStrings } from '../../../lib/lang.tsx';
import { Icon } from '../../../ui/Icon.tsx';
import { plainOf, shownFacts } from './facts.ts';
import './check.css';

const strings = defineStrings(
  {
    unclear: 'Not clear on your paper',
    says: 'Your paper says:',
    typed: 'You typed this line yourself.',
  },
  {
    unclear: 'Pas clair sur votre feuille',
    says: 'Votre feuille dit\u00a0:',
    typed: 'Vous avez écrit cette ligne.',
  },
);

function Words({ text }: { text: string | Localized }) {
  return typeof text === 'string' ? text : <Said text={text} />;
}

interface LineCardProps {
  item: PlanItem;
  clinic: Clinic;
  /** Shows the exact words copied from the paper under the plain ones. */
  evidence?: boolean;
  /** Smaller title, for lists of several lines. */
  compact?: boolean;
}

/** One line in plain words, part by part. A part the paper does not make clear says so in red pen. */
export function LineCard({ item, clinic, evidence = false, compact = false }: LineCardProps) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const plain = plainOf(item, lang, clinic);
  const facts = shownFacts(plain, item);

  return (
    <div className="line-card" data-red={plain.red || undefined} data-compact={compact || undefined}>
      <p className="line-title">
        <Icon name={plain.icon} size={compact ? 26 : 32} />
        <span>
          <strong>
            <Words text={plain.title} />
          </strong>
          {plain.subtitle && (
            <span>
              <Words text={plain.subtitle} />
            </span>
          )}
        </span>
      </p>
      {facts.length > 0 && (
        <dl className="line-facts">
          {facts.map((fact) => (
            <div key={fact.key} data-missing={fact.value === null || undefined}>
              <dt>{fact.label}</dt>
              <dd className="numerals">
                {fact.value === null ? (
                  <>
                    <Icon name="warning" size={20} />
                    {t.unclear}
                  </>
                ) : (
                  <Words text={fact.value} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {evidence &&
        (item.sourceText ? (
          <p className="line-source">
            <span>{t.says}</span> <Highlighted>{item.sourceText}</Highlighted>
          </p>
        ) : (
          <p className="line-source">{t.typed}</p>
        ))}
    </div>
  );
}
