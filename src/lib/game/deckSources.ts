// CPU戦とルームのデッキ候補を集約する。使用可否は共通ルールで判定し、使用できない理由も返す。
import { deckRuleErrors, randomDeck } from '@pplale/game-core';
import type { Deck, Fruit, MatchRules } from '@pplale/game-core';
import { demoDeck, fruitsOfDeck, gameCatalog } from './catalog';
import { asGameDeck } from './deckStore';
import type { StoredDeck } from './deckStore';
import type { Translate } from './sessionStore';

type DeckSourceId = 'trial' | 'random' | 'saved';

/** One deck a selector offers. */
export interface DeckChoice {
  /** Unique among all sources: the selector's value. */
  id: string;
  source: DeckSourceId;
  name: string;
  /** Null for a deck whose cards are drawn up when the match starts. */
  fruits: readonly Fruit[] | null;
  /** Shown beside the name: the size of the deck, or how it is made. */
  note: string;
  /** Why the rules do not allow it (empty when they do). */
  errors: string[];
  /** The deck to play with. A source that makes its deck on demand makes it from the seed: another seed, another deck. */
  deck: (seed: number) => Deck;
}

interface SourceContext {
  /** Saved decks on the player's account or in this browser. */
  saved: StoredDeck[];
  /** Names the rules in the reasons: このルール, このルーム … */
  where?: string;
}
interface DeckSource {
  id: DeckSourceId;
  /** What the source has for a match with these rules, usable or not. */
  choices: (rules: MatchRules, context: SourceContext) => DeckChoice[];
}

const size = (deck: Deck) => `${deck.yojo.length} / ${deck.sweet.length}`;
function ready(source: DeckSourceId, id: string, deck: Deck, rules: MatchRules, where?: string): DeckChoice {
  return {
    id: `${source}:${id}`,
    source,
    name: deck.name,
    fruits: fruitsOfDeck(deck),
    note: size(deck),
    errors: deckRuleErrors(deck, rules, gameCatalog, where),
    deck: () => deck,
  };
}

/** In the order the selectors list them; the first usable one is chosen until the player picks another. */
const deckSources: DeckSource[] = [
  // Ready-made decks that need no login.
  { id: 'trial', choices: (rules, { where }) => [ready('trial', 'strawberry', demoDeck, rules, where)] },
  // おまかせ: made anew for every match from the cards the rules allow.
  {
    id: 'random',
    choices: rules => [{
      id: 'random:deck', source: 'random', name: 'おまかせデッキ', fruits: null, note: 'ルールに合うカードからランダム',
      errors: randomDeck(rules, gameCatalog, 0) ? [] : ['このルールで使えるカードだけでは、デッキを作れません'],
      deck: seed => {
        const deck = randomDeck(rules, gameCatalog, seed);
        if (!deck) throw new Error('このルールで使えるカードだけでは、デッキを作れません');
        return deck;
      },
    }],
  },
  { id: 'saved', choices: (rules, { saved, where }) => saved.map(deck =>
    ready('saved', deck.id, asGameDeck({ ...deck, name: deck.name || '無名のデッキ' }), rules, where)) },
];

/** The names the game itself gives decks (the player's own names are never translated). */
const givenNames = new Set([demoDeck.name, 'おまかせデッキ', '無名のデッキ', 'あなた', '相手', 'CPU']);
/**
 * A deck's name in the current language: a choice's name, or a match deck's (`あなた · おまかせデッキ`,
 * see match.ts). Only the parts the game made are translated.
 */
export const deckNameIn = (name: string, t: Translate) => name.split(' · ').map(part => givenNames.has(part) ? t(part) : part).join(' · ');

/** Every deck the sources have for these rules. */
export const deckChoices = (rules: MatchRules, context: SourceContext): DeckChoice[] => deckSources.flatMap(source => source.choices(rules, context));

/** The choice to play with: the selected one while the rules allow it, else the first they allow (none: undefined). */
export const usableChoice = (choices: DeckChoice[], selected: string): DeckChoice | undefined =>
  choices.find(choice => choice.id === selected && !choice.errors.length) ?? choices.find(choice => !choice.errors.length);
