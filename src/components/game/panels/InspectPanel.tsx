'use client';

import { attackOf, costOf, hpOf } from '@pplale/game-core';
import { gameCatalog } from '@/lib/game/catalog';
import { useBoardContext } from '../board/BoardContext';
import { GameCard } from '../GameCard';
import { CardAbilities, useCardAbilities } from '../CardAbilities';
import styles from '../BoardEmulator.module.css';
import { useI18n } from '@/i18n/LocaleProvider';

/**
 * Enlarged card with current stats; in same-device play, damage marbles can be adjusted. 閉じる sits
 * beside the card, where the buttons of a hand card chosen in play are.
 */
export function InspectPanel({ uid }: { uid: string }) {
  const { game, mode, act, setPanel } = useBoardContext();
  const card = game.cards[uid];
  const abilities = useCardAbilities(card);
  const { t } = useI18n();
  const owner = ([0, 1] as const).find(side => game.players[side].hand.includes(uid) || game.players[side].field.includes(uid));
  const inHand = owner !== undefined && game.players[owner].hand.includes(uid);
  const onField = owner !== undefined && game.players[owner].field.includes(uid);
  return <>
    <div className={styles.inspectImage}>
      <GameCard id={card.cardId} instance={card} sizes="(max-width: 700px) 90vw, 560px" currentCost={inHand ? costOf(game, uid, gameCatalog, owner) : undefined} />
    </div>
    <div className={styles.inspectSide}>
    <div className={styles.inspectActions}>
      <p>{t('攻撃 {attack} / 残りHP {hp}', { attack: attackOf(card, gameCatalog), hp: hpOf(card, gameCatalog) })}</p>
      <CardAbilities abilities={abilities} />
      {mode === 'hotseat' && onField && <div className={styles.testControls}>
        <h3>{t('ダメージのおはじき')}</h3>
        {[-1, 1].map(delta => <button key={delta} onClick={() => act({ type: 'adjust', actor: owner, resource: 'damage', delta, uid })}>{delta < 0 ? '−1' : '＋1'}</button>)}
      </div>}
    </div>
    <div className={styles.cardSelectionActions}><button onClick={() => setPanel(null)}>{t('閉じる')}</button></div>
    </div>
  </>;
}
