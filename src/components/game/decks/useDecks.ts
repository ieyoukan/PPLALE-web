'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { DECKS_CHANGED, listDecks } from '@/lib/game/deckStore';
import type { StoredDeck } from '@/lib/game/deckStore';

const emptyDecks: StoredDeck[] = [];

/** This player's decks (this browser's as a guest), read again after every save or delete. `uid`: where they are saved. */
export function useDecks() {
  const { user, loading: authLoading } = useAuth();
  const uid = user?.uid ?? null;
  const [state, setState] = useState<{ owner: string | null; decks: StoredDeck[]; failed: boolean } | null>(null);
  useEffect(() => {
    if (authLoading) return;
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      try {
        const decks = await listDecks(uid);
        if (request === latest) setState({ owner: uid, decks, failed: false });
      } catch {
        if (request === latest) setState(previous => ({ owner: uid, decks: previous?.owner === uid ? previous.decks : emptyDecks, failed: true }));
      }
    };
    void load();
    window.addEventListener(DECKS_CHANGED, load);
    return () => { latest++; window.removeEventListener(DECKS_CHANGED, load); };
  }, [uid, authLoading]);
  // Never show another account's decks while the new one's are on their way.
  const mine = !authLoading && state?.owner === uid ? state : null;
  return { uid, decks: mine?.decks ?? emptyDecks, loading: !mine, failed: !!mine?.failed };
}
