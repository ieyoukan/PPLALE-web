'use client';

// CPU戦とルームで共用するデッキ選択。候補と使用できない理由はlib/game/deckSources.tsから取得する。
import { useMemo } from 'react';
import type { MatchRules } from '@pplale/game-core';
import { deckChoices, deckNameIn } from '@/lib/game/deckSources';
import { useI18n } from '@/i18n/LocaleProvider';
import type { DeckChoice } from '@/lib/game/deckSources';
import { useDeckSearch } from '@/components/shared/deck/DeckSearch';
import { useDecks } from './decks/useDecks';

/** Every deck there is for a match with these rules (`where` names them in the reasons), and how the saved ones are doing. */
export function useDeckChoices(rules: MatchRules, where?: string) {
  const { decks, loading, failed } = useDecks();
  // Socket views contain fresh objects even when the deck rules have not changed.
  const key = JSON.stringify(rules);
  const choices = useMemo(() => deckChoices(JSON.parse(key) as MatchRules, { saved: decks, where }), [key, decks, where]);
  const error = failed ? '保存済みデッキを読み込めませんでした。接続とログイン状態を確認してください。' : '';
  return { choices, saved: { decks, loading, error } };
}

export function useDeckChoiceSearch(choices: DeckChoice[]) {
  const { t } = useI18n();
  const search = useDeckSearch();
  const visibleChoices = choices.filter(choice => search.matches(deckNameIn(choice.name, t), choice.fruits));
  return { search, visibleChoices };
}

/** `chosen` is what `usableChoice` gave; without one, no deck fits the rules. */
export function DeckSelect({ choices, chosen, onChange }: { choices: DeckChoice[]; chosen: DeckChoice | undefined; onChange: (id: string) => void }) {
  const { t } = useI18n();
  const optionText = (choice: DeckChoice) => t('{name}（{note}）', { name: deckNameIn(choice.name, t), note: t(choice.errors.length ? 'このルールでは使えません' : choice.note) });
  return <select value={chosen?.id ?? ''} onChange={event => onChange(event.target.value)}>
    {!chosen && <option value="" disabled>{t('このルールで使えるデッキがありません')}</option>}
    {/* A search can hide the current choice from the menu while the select keeps its value. */}
    {chosen && !choices.some(choice => choice.id === chosen.id) && <option value={chosen.id} hidden>{optionText(chosen)}</option>}
    {choices.map(choice => <option key={choice.id} value={choice.id} disabled={!!choice.errors.length}>
      {optionText(choice)}
    </option>)}
  </select>;
}

/** Why the decks that cannot be chosen do not fit (nothing when all of them do). */
export function UnusableDecks({ choices, className }: { choices: DeckChoice[]; className?: string }) {
  const { t, gameText } = useI18n();
  const unusable = choices.filter(choice => choice.errors.length);
  if (!unusable.length) return null;
  return <details className={className}>
    <summary>{t('使えないデッキの理由')}</summary>
    {unusable.map(choice => <p key={choice.id}>{t('{name}：{text}', { name: deckNameIn(choice.name, t), text: choice.errors.map(gameText).join(' / ') })}</p>)}
  </details>;
}
