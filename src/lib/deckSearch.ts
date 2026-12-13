import type { Fruit } from '@pplale/game-core';
import { foldName } from './game/profileSearch.ts';

export type DeckFruitMode = 'any' | 'include' | 'exclude';
export type DeckFruitModes = Readonly<Record<Fruit, DeckFruitMode>>;
export const noFruitFilter: DeckFruitModes = { strawberry: 'any', grape: 'any', melon: 'any', orange: 'any' };
/** The web filters use the engine's fruit order without loading its runtime. */
export const deckFruitOptions = Object.keys(noFruitFilter) as readonly Fruit[];

/** The deck's fruits in release order, counting each fruit once. */
export function fruitsOfCards(ids: readonly string[], fruitOf: (id: string) => string | undefined): Fruit[] {
  const used = new Set(ids.map(fruitOf));
  return deckFruitOptions.filter(fruit => used.has(fruit));
}

export function exactDeckFruitModes(included: readonly Fruit[]): DeckFruitModes {
  const modes = { ...noFruitFilter };
  for (const fruit of deckFruitOptions) modes[fruit] = included.includes(fruit) ? 'include' : 'exclude';
  return modes;
}

/** A random deck has no known composition until it is made. */
export function matchesDeckFruits(composition: readonly Fruit[] | null, modes: DeckFruitModes): boolean {
  return deckFruitOptions.every(fruit => {
    const mode = modes[fruit];
    if (mode === 'any') return true;
    return composition !== null && composition.includes(fruit) === (mode === 'include');
  });
}

export function deckSearchMatcher(query: string, modes: DeckFruitModes, fruitLabel: (fruit: Fruit) => string) {
  const term = foldName(query);
  const searchedFruit = deckFruitOptions.find(fruit => fruit === term || foldName(fruitLabel(fruit)) === term);
  return (name: string, composition: readonly Fruit[] | null) => {
    const matchesQuery = searchedFruit ? composition?.includes(searchedFruit) : !term || foldName(name).includes(term);
    return !!matchesQuery && matchesDeckFruits(composition, modes);
  };
}
