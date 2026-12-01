'use client';

import Image from 'next/image';
import type { Fruit, Instance, Keyword } from '@pplale/game-core';
import { useI18n } from '@/i18n/LocaleProvider';
import { fruitIllustrations } from '@/lib/game/roomThumbnail';
import { keywordNames } from './labels';
import styles from './BoardEmulator.module.css';

type Ability = { key: Keyword | 'shield' | 'temporary-immobile'; label: string; shortLabel: string; fruit?: Fruit };
const targetingAbilities: Ability['key'][] = ['guard', 'taunt', 'hide', 'evade'];
const colorTagFruit: Partial<Record<Keyword, Fruit>> = { colorOrange: 'orange', colorStrawberry: 'strawberry', colorGrape: 'grape', colorMelon: 'melon' };
const shortNames: Partial<Record<Keyword, string>> = { destroyImmune: '効果破壊×', exileAtEnd: '終了時除外', encore: '再行動' };

export function useCardAbilities(instance?: Instance | null) {
  const { t } = useI18n();
  if (!instance) return [];

  const abilities = [...new Set(instance.keywords)].map<Ability>(keyword => {
    const label = keyword === 'evade' ? t('おにごっこ≧{n}', { n: instance.evasion ?? 5 })
      : keyword === 'hide' ? t(instance.slot === null ? 'かくれんぼ' : instance.hiding ? 'かくれんぼ中' : 'かくれんぼ終了')
      : t(keywordNames[keyword]);
    const fruit = colorTagFruit[keyword];
    const shortName = shortNames[keyword];
    const shortLabel = fruit ? t('色おに')
      : keyword === 'hide' && instance.slot !== null ? t(instance.hiding ? 'かくれ中' : 'かくれ終了')
      : keyword === 'evade' ? t('回避≧{n}', { n: instance.evasion ?? 5 })
      : shortName ? t(shortName) : label;
    return { key: keyword, label, shortLabel, fruit };
  });
  if (instance.shield) {
    const label = t('バリア');
    abilities.push({ key: 'shield', label, shortLabel: label });
  }
  // Given for a time (ちょり); the engine removes it when it ends.
  if (instance.immobileUntil !== undefined && !instance.keywords.includes('immobile')) {
    abilities.push({ key: 'temporary-immobile', label: t('行動不能（一時）'), shortLabel: t('行動不能') });
  }
  return abilities;
}

export function CardAbilities({ abilities, compact = false }: {
  abilities: Ability[];
  compact?: boolean;
}) {
  if (!abilities.length) return null;
  // Keep abilities that restrict targeting visible when several effects are active.
  const important = compact ? targetingAbilities.flatMap(key => abilities.filter(ability => ability.key === key)) : [];
  const sorted = important.length ? [...important, ...abilities.filter(({ key }) => !targetingAbilities.includes(key))] : abilities;
  // Give the count its own line when there are several abilities. Keep both target restrictions if present.
  const showBoth = important[0]?.key === 'guard' && important[1]?.key === 'taunt';
  const visible = compact ? sorted.slice(0, abilities.length <= 2 || showBoth ? 2 : 1) : abilities;
  const more = abilities.length - visible.length;
  return <span className={`${styles.keywordBadges} ${compact ? styles.fieldAbilities : ''}`} aria-hidden={compact || undefined}>
    {visible.map(({ key, label, shortLabel, fruit }, index) => <span key={key} className={key === 'taunt' ? styles.tauntBadge : undefined}>
      <span>{compact ? shortLabel : label}</span>
      {compact && fruit && <Image src={fruitIllustrations[fruit]} alt="" width={14} height={14} unoptimized />}
      {more > 0 && visible.length === 2 && index === 0 && <small>+{more}</small>}
    </span>)}
    {more > 0 && visible.length === 1 && <span>+{more}</span>}
  </span>;
}
