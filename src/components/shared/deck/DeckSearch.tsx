import { useId, useState } from 'react';
import Image from 'next/image';
import type { Fruit } from '@pplale/game-core';
import { useI18n } from '@/i18n/LocaleProvider';
import { deckFruitOptions, deckSearchMatcher, exactDeckFruitModes, noFruitFilter } from '@/lib/deckSearch';
import type { DeckFruitMode } from '@/lib/deckSearch';
import { fruitIllustrations } from '@/lib/game/roomThumbnail';
import { GameIcon } from '@/components/shared/ui/GameIcon';
import styles from './DeckSearch.module.css';

const nextMode: Record<DeckFruitMode, DeckFruitMode> = { any: 'include', include: 'exclude', exclude: 'any' };
const modeText = { any: '{fruit}は指定なし', include: '{fruit}を含む', exclude: '{fruit}を含まない' };

export function useDeckSearch() {
  const { fruitLabel } = useI18n();
  const [query, setQuery] = useState('');
  const [fruitModes, setFruitModes] = useState(noFruitFilter);
  const modes = Object.values(fruitModes);
  const hasFruitFilter = modes.some(mode => mode !== 'any');
  const canNarrow = modes.includes('include') && modes.includes('any');
  const matches = deckSearchMatcher(query, fruitModes, fruitLabel);

  const cycleFruit = (fruit: Fruit) => setFruitModes(current => ({ ...current, [fruit]: nextMode[current[fruit]] }));
  const onlyIncluded = () => setFruitModes(current => exactDeckFruitModes(deckFruitOptions.filter(fruit => current[fruit] === 'include')));
  const clearFruits = () => setFruitModes(noFruitFilter);
  return { query, setQuery, fruitModes, hasFruitFilter, canNarrow, cycleFruit, onlyIncluded, clearFruits, matches };
}

export function DeckSearch({ search, className }: { search: ReturnType<typeof useDeckSearch>; className?: string }) {
  const { t, fruitLabel } = useI18n();
  const id = useId();
  return <div className={className ? `${styles.search} ${className}` : styles.search}>
    <label className={styles.field}>
      <GameIcon name="search" />
      <input type="search" value={search.query} onChange={event => search.setQuery(event.target.value)} placeholder={t('名前・フルーツ')} aria-label={t('デッキを探す')} />
    </label>
    <div className={styles.fruits} role="group" aria-label={t('フルーツで絞る')}>
      {deckFruitOptions.map(fruit => {
        const name = fruitLabel(fruit), mode = search.fruitModes[fruit];
        const description = t(modeText[mode], { fruit: name });
        const descriptionId = `${id}-${fruit}`;
        return <button key={fruit} type="button" className={styles.fruit} data-fruit-mode={mode}
          aria-label={name} aria-describedby={descriptionId} aria-pressed={mode === 'exclude' ? 'mixed' : mode === 'include'} title={description}
          onClick={() => search.cycleFruit(fruit)}>
          <Image src={fruitIllustrations[fruit]} alt="" width={24} height={24} />
          {mode !== 'any' && <GameIcon name={mode === 'include' ? 'check' : 'close'} className={styles.mark} />}
          <span id={descriptionId} hidden>{description}</span>
        </button>;
      })}
      <button type="button" className={styles.only} disabled={!search.canNarrow} onClick={search.onlyIncluded}>{t('選んだフルーツだけ')}</button>
      <button type="button" className={styles.clear} disabled={!search.hasFruitFilter} onClick={search.clearFruits} aria-label={t('フルーツの指定を解除')} title={t('フルーツの指定を解除')}><GameIcon name="refresh" /></button>
    </div>
  </div>;
}
