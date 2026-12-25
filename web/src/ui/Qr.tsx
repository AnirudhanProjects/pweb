import { useMemo } from 'react';
import { encode } from 'uqr';

/** A code to scan with a phone camera. Always black on white with a quiet edge, so it reads at a distance. */
export function Qr({ text, label, className = '' }: { text: string; label: string; className?: string }) {
  const { path, size } = useMemo(() => {
    const code = encode(text, { ecc: 'M', border: 3 });
    let d = '';
    code.data.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (!row[x]) continue;
        const start = x;
        while (row[x + 1]) x++;
        d += `M${start} ${y}h${x - start + 1}v1H${start}z`;
      }
    });
    return { path: d, size: code.size };
  }, [text]);

  return (
    <svg className={className} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <path d={`M0 0h${size}v${size}H0z`} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
