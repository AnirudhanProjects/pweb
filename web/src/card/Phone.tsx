import type { ReactNode } from 'react';
import './phone.css';

/** The outline of a phone, drawn flat. The children are what its screen shows. */
export function Phone({ buzzing = false, children }: { buzzing?: boolean; children: ReactNode }) {
  return (
    <div className="phone" data-buzzing={buzzing || undefined}>
      <div className="phone-body">
        <div className="phone-screen">{children}</div>
      </div>
      {buzzing && (
        <>
          <Waves />
          <Waves />
        </>
      )}
    </div>
  );
}

/** Pen strokes beside a buzzing phone. */
function Waves() {
  return (
    <svg className="phone-waves" viewBox="0 0 24 72" aria-hidden="true">
      <path d="M17 16C10.500 28 10.200 43 16.500 56M8 6.500C-1 25-.900 47 7.500 65.500" />
    </svg>
  );
}
