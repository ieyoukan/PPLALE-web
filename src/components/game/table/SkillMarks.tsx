import type { CSSProperties, ReactNode } from 'react';
import type { Mark, SkillSpot } from '../board/skillEffect';
import { STAGE_HEIGHT } from '../stage/stageSpace';
import styles from './SkillMarks.module.css';

const blush = 'var(--brand-blush)', peach = 'var(--brand-peach)', paper = 'var(--brand-paper)';
const gold = 'var(--brand-vanilla)', cocoa = 'var(--brand-cocoa)', sage = 'var(--brand-sage)';
const heart = 'M0 31C-54-2-23-44 0-19C23-44 54-2 0 31Z';
const twinkle = 'M0-32Q4-4 24 0Q4 4 0 32Q-4 4-24 0Q-4-4 0-32Z';
const star = 'M0-34 11-12 35-9 17 8 21 32 0 20-21 32-17 8-35-9-11-12Z';
const face = <g fill={cocoa} stroke="none">
  <ellipse cx="-11" cy="-1" rx="2.6" ry="3.5" /><ellipse cx="11" cy="-1" rx="2.6" ry="3.5" />
  <path d="M-4 4Q0 11 4 4" fill="none" stroke={cocoa} strokeWidth="2.7" />
  <ellipse cx="-17" cy="6" rx="4" ry="2.5" fill={peach} /><ellipse cx="17" cy="6" rx="4" ry="2.5" fill={peach} />
</g>;
const wings = [-1, 1].map(side => <path key={side} transform={`scale(${side} 1)`} fill={paper}
  d="M9-8Q27-9 46-26Q51-11 37-3Q44-1 45-5Q44 7 29 10L36 11Q28 23 11 14Z" />);

const marks: Record<Mark, ReactNode> = {
  charge: <>{wings}<path d={star} transform="scale(.76)" fill={gold} /><path d="M0-14-6-5" stroke={paper} /></>,
  candy: <>
    <path d="M-13 0-42-20-39-6-45 1-39 8-42 20ZM13 0 42-20 39-6 45 1 39 8 42 20Z" fill={gold} />
    <circle r="25" fill={blush} />
    <path fill={peach} stroke="none" d="M-22-8Q-4-10 4-23L15-18Q3-2-23 3ZM-17 15Q8 11 20-12L23 1Q14 17-6 23Z" />
    <path d="M-15-10Q-12-16-6-16" stroke={paper} />
  </>,
  gem: <>
    <path d="M-31-8-17-30H17L31-8 0 32Z" fill={sage} />
    <path d="M-29-8H29M-16-28-9-8 0 30 9-8 16-28" fill="none" stroke={paper} strokeWidth="3" />
    <path d="M0-30-9-8H9Z" fill={paper} stroke="none" />
    <path d={twinkle} transform="translate(22 -23) scale(.5)" fill={gold} />
  </>,
  plaster: <g transform="rotate(-30)">
    <rect x="-41" y="-17" width="82" height="34" rx="16" fill={peach} />
    <rect x="-16" y="-17" width="32" height="34" rx="6" fill={paper} strokeWidth="3" />
    <path d={heart} transform="scale(.34)" fill={peach} stroke="none" />
    {[-28, 28].map(x => <path key={x} d={`M${x}-5v1m0 8v1`} />)}
  </g>,
  shield: <>
    <path d="M0-33Q13-22 30-23Q34 19 0 36Q-34 19-30-23Q-13-22 0-33Z" fill={gold} />
    <path d="M0-23 21-16Q21 12 0 26Q-21 12-21-16Z" fill={paper} stroke="none" />
    <path d={heart} transform="scale(.5)" fill={peach} />
  </>,
  heart: <>
    <path d={heart} fill={peach} />
    <path d="M-9-2H9M0-11V7M-23-12Q-22-18-16-18" stroke={paper} strokeWidth="6" />
  </>,
  crown: <>
    <path d="M-27 22-37-19-14-4 0-30 14-4 37-19 27 22Z" fill={gold} />
    <path d="M-27 13H27" strokeWidth="3" />
    {[-36, 0, 36].map(x => <circle key={x} cx={x} cy={x ? -19 : -30} r="6" fill={paper} />)}
    <path d="M0-13 7-3 0 6-7-3Z" fill={peach} strokeWidth="3" />
  </>,
  hammer: <g transform="rotate(27)">
    <rect x="-6" y="-7" width="12" height="48" rx="6" fill={gold} />
    <rect x="-29" y="-33" width="58" height="36" rx="7" fill={peach} />
    {[-32, 20].map(x => <rect key={x} x={x} y="-36" width="12" height="42" rx="5" fill={blush} />)}
    <path d={star} transform="translate(0 -15) scale(.36)" fill={gold} />
  </g>,
  bear: <>
    {[-24, 24].map(x => <circle key={x} cx={x} cy="-21" r="12" fill={peach} />)}
    <path d="M-33 4C-32-38 32-38 33 4C34 37-34 37-33 4Z" fill={gold} />
    <ellipse cy="10" rx="14" ry="12" fill={paper} stroke="none" />
    {face}<path d="M-3 3H3L0 6Z" fill={cocoa} strokeWidth="2" />
  </>,
  paw: <g fill={peach}>
    <path d="M0-5C12-5 32 19 23 27C14 35 9 25 0 27C-9 25-14 35-23 27C-32 19-12-5 0-5Z" />
    {[-29, -11, 11, 29].map(x => <ellipse key={x} cx={x} cy={Math.abs(x) > 20 ? -6 : -23} rx="8" ry="10" />)}
  </g>,
  wing: <>
    {wings}
    <rect x="-20" y="-20" width="40" height="40" rx="9" fill={paper} />
    {[-9, 9].map(x => <path key={x} d={`M${x}-11v.1m0 11v.1m0 11v.1`} strokeWidth="6" />)}
  </>,
  charm: <>
    <path d={heart} fill={blush} />
    {face}
    <path d={twinkle} transform="translate(26 -24) scale(.49)" fill={gold} />
  </>,
  lock: <>
    <path d="M-17-7V-15A17 17 0 0 1 17-15V-7" fill="none" strokeWidth="10" />
    <path d="M-17-7V-15A17 17 0 0 1 17-15V-7" fill="none" stroke={gold} />
    <path d={heart} transform="translate(0 8)" fill={peach} />
    <path d="M0 5v10" strokeWidth="6" /><circle cy="5" r="5" fill={cocoa} />
  </>,
};

export function SkillMarks({ spots }: { spots: SkillSpot[] }) {
  return <div className={styles.layer} aria-hidden="true">
    {spots.map(({ rect, mark, delay, offset, small }, i) => {
      const y = rect.y + rect.height / 2;
      // Two stacked counter labels can reach past the near edge of a wide panel.
      const near = y > STAGE_HEIGHT / 2;
      const reach = near && rect.width > 150 ? 94 : Math.min(64, rect.height / 2 + 5);
      // PP is directly under the end-turn button. Light up the bottom of that panel instead.
      const top = mark === 'gem' ? rect.y + rect.height - 10 : near ? y - reach : y + reach;
      const stamp = mark === 'hammer' || mark === 'paw' || mark === 'lock';
      return <div key={i} data-skill-mark={mark} className={styles.spot} data-small={small || undefined}
        style={{ left: rect.x + rect.width / 2 + offset, top, '--start': `${delay}ms` } as CSSProperties}>
        {!small && <svg className={styles.rays} viewBox="-50 -50 100 100">
          <path d="M-36 2H-46M36 2H46M-29-21-36-28M29-21 36-28M-29 23-36 30M29 23 36 30" />
        </svg>}
        <svg className={stamp ? styles.stamp : styles.lift} viewBox="-50 -50 100 100">{marks[mark]}</svg>
        {!small && [-1, 1].map(side => <svg key={side} className={styles.spark} viewBox="-50 -50 100 100"
          style={{ marginLeft: side * 78, marginTop: side * 24, animationDelay: `${delay + (side > 0 ? 225 : 115)}ms` }}>
          {mark === 'heart' || mark === 'plaster' || mark === 'shield'
            ? <path d="M-8-28H8V-8H28V8H8V28H-8V8H-28V-8H-8Z" fill={sage} />
            : <path d={mark === 'hammer' || mark === 'crown' ? star : twinkle} />}
          <path d={twinkle} transform={`translate(${side * 19} 44) scale(.46)`} />
        </svg>)}
      </div>;
    })}
  </div>;
}
