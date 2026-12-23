import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { ShureiEffect } from '../board/shureiEffect';
import styles from './ShureiMagic.module.css';

const star = 'M0 -46 Q6 -7 34 0 Q6 6 0 46 Q-6 6 -34 0 Q-6 -7 0 -46Z';
const snow = [0, 60, 120, 180, 240, 300].map(angle =>
  <path key={angle} transform={`rotate(${angle})`} d="M0 0V-45M-10-37 0-28 10-37M-7-24 0-17 7-24" />);
// The small fragments share the same facets as the falling icicles.
const ice = <g stroke="none">
  <path d="M-3-49 17-26 12-3 0 49 -17-22Z" fill="var(--ice-light)" stroke="var(--brand-paper)" strokeWidth="2.4" />
  <path d="M-3-49 17-26 5-13Z M5-13 12-3 0 49Z" fill="var(--ice-deep)" />
  <path d="M-17-22 -6-32 5-13 0 49Z M17-26 12-3 5-13Z" fill="var(--ice-mid)" />
  <path d="M-3-49 -6-32 -17-22Z M-6-32 5-13 -2 21Z M-12-14 -5 3 0 49Z" fill="var(--brand-paper)" opacity=".85" />
  <path d="M-13-29 -6-32 5-13 16-26 M-7-5 0-9 4-8 10-16 M-1-9 -3-14" fill="none" stroke="var(--brand-paper)" strokeWidth="1.2" />
</g>;

// Feathered rime on the edges, with a clear centre so the card still shows through.
function Frost({ frozen }: { frozen: boolean }) {
  const id = useId();
  return <>
    <defs>
      <radialGradient id={id} r="65%">
        <stop stopColor="var(--ice-light)" stopOpacity=".15" />
        <stop offset=".62" stopColor="var(--ice-mid)" stopOpacity=".56" />
        <stop offset=".86" stopColor="var(--ice-deep)" stopOpacity=".86" />
        <stop offset="1" stopColor="var(--brand-paper)" />
      </radialGradient>
    </defs>
    <path d="M-49-61 -36-75 29-73 49-59 47 56 30 75 -31 72 -48 55Z" fill={`url(#${id})`} strokeWidth="1.5" />
    {[-1, 1].map(sign => <g key={sign} transform={`scale(${sign})`} stroke="none">
      <path d="M-49-61 -36-75 -41-35 -25-48 -43 17Z M-48 55 -31 72 15 74 -12 57 -35 61 -40 14Z" fill="var(--ice-light)" />
      <path d="M-49-61 -41-35 -43 17Z M-48 55 -35 61 -31 72Z M-31 72 -12 57 15 74Z" fill="var(--ice-mid)" />
      <path d="M-47 53 -37 18 -35 59 -18 32 -25 59 4 69 -32 65Z M-45-54 -37-67 -42-30Z" fill="var(--brand-paper)" opacity=".85" />
      <g fill="none" stroke="var(--brand-paper)" strokeWidth="1.25" strokeLinecap="round">
        <path d="M-48 45 -27 22 -30 7 -20-7 M-28 21 -12 17 -6 7 M-30 10 -41 3 M-37 33 -35 17 M-39 36 -24 31 M-23 20 -20 12 M-18 19 -13 24 M-41-62 -29-51 -27-39 -12-27 -9-15 M-29-51 -18-56 -5-49" />
        <path d="M-40 61 -29 46 -7 43 7 25 M-30 47 -27 34 M-8 43 1 55 M-41-25 -32-36 -20-35 M-24-34 -21-48 -8-58" opacity=".7" strokeWidth=".8" />
      </g>
      <g fill="var(--brand-paper)">
        <path d="M-40-22l3 8 6 2-6 2-3 9-2-9-6-2 6-2Z M-14 45l2 5 5 1-5 2-2 5-1-5-4-2 4-1Z" />
        <circle cx="-33" cy="-19" r="1.6" /><circle cx="-27" cy="-14" r="1" /><circle cx="-21" cy="39" r="2" />
        <circle cx="-32" cy="28" r="1.5" /><circle cx="-24" cy="32" r="1" /><circle cx="-5" cy="60" r="1.6" />
      </g>
    </g>)}
    <g className={styles.snow} transform={frozen ? 'scale(.82)' : 'translate(0 -44) scale(.55)'}>{snow}</g>
  </>;
}

function Sparkles({ shards = false, inward = false }) {
  return Array.from({ length: 9 }, (_, i) => {
    const angle = i * Math.PI * 2 / 9;
    return <svg key={i} viewBox="-50 -50 100 100" className={inward ? styles.gather : styles.scatter}
      style={{ '--x': `${Math.cos(angle) * (i % 2 ? 68 : 48)}px`, '--y': `${Math.sin(angle) * 69}px`,
        '--offset': `${i * 22}ms`, width: shards ? 34 : i % 2 ? 25 : 15 } as CSSProperties}>
      {shards ? <g transform={`rotate(${i * 40})`}>{ice}</g> : <path d={star} />}
    </svg>;
  });
}

function Sky() {
  return <>
    <div className={styles.sky}>
      {Array.from({ length: 32 }, (_, i) => <svg key={i} viewBox="-50 -50 100 100"
        style={{ left: `${(i * 37) % 99}%`, top: `${(i * 53) % 96}%`, width: 9 + i % 4 * 6, '--offset': `${i % 7 * 48}ms` } as CSSProperties}>
        <path d={star} />
      </svg>)}
    </div>
    <svg className={styles.nova} viewBox="-100 -100 200 200">
      <circle r="58" fill="none" strokeWidth="1" />
      <path d="M0-98 6-17 38-38 17-6 98 0 17 6 38 38 6 17 0 98 -6 17 -38 38 -17 6 -98 0 -17-6 -38-38 -6-17Z" />
      <path d={star} fill="var(--brand-paper)" />
    </svg>
  </>;
}

export function ShureiMagic({ effect }: { effect: ShureiEffect }) {
  const { spell, casting, spots, delay, freeze } = effect;
  return <div className={styles.layer} data-spell={spell} data-casting={casting || undefined} aria-hidden="true"
    style={{ '--start': `${delay}ms`, '--freeze': `${freeze}ms` } as CSSProperties}>
    {spell === 'flare' && <Sky />}
    {spots.map(({ x, y, width, height }, i) => <div key={i} className={styles.spot}
      style={{ left: x + width / 2, top: y + height / 2, '--stagger': `${i * 45}ms` } as CSSProperties}>
      {casting ? <svg viewBox="-50 -50 100 100" className={styles.cast}>
        <circle r="47" fill="none" strokeWidth="1" />
        {spell === 'charge' ? <path d={star} /> : <g className={styles.snow}>{snow}</g>}
      </svg> : <>
        {spell === 'moon' && <svg viewBox="-50 -50 100 100" className={styles.moon}>
          <path d="M13-42A43 43 0 1 0 43 12A36 36 0 0 1 13-42Z" />
          <path d={star} transform="translate(24 -20) scale(.38)" />
        </svg>}
        {spell === 'charge' && <svg className={styles.burst} viewBox="-50 -50 100 100">
          <path d="M0-43 12-15 43-12 20 9 26 40 0 24 -26 40 -20 9 -43-12 -12-15Z" />
          <path d={star} transform="scale(.43)" fill="var(--brand-paper)" />
        </svg>}
        {spell === 'rain' && [-1, 0, 1].map(n => <svg key={n} className={styles.drop} viewBox="-50 -50 100 100"
          style={{ marginLeft: n * 56, '--offset': `${(n + 1) * 85}ms` } as CSSProperties}>{ice}</svg>)}
        {(spell === 'zero' || spell === 'veil') && <svg className={spell === 'zero' ? styles.freeze : styles.veil} viewBox="-50 -75 100 150" style={{ width: width + 14 }}>
          <Frost frozen={spell === 'zero'} />
        </svg>}
        <Sparkles shards={spell === 'zero' || spell === 'rain' || spell === 'veil'} inward={spell === 'moon'} />
      </>}
    </div>)}
  </div>;
}
