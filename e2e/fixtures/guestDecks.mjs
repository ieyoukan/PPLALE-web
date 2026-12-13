/** Seed the site and game's shared browser storage before the game loads. */
export function seedGuestDecks(page, decks) {
  return page.addInitScript(entries => {
    if (localStorage.getItem('localDecks')) return;
    localStorage.setItem('localDecks', JSON.stringify(entries.map(({ id }) => ({ id }))));
    for (const { id, name, yojo, sweet, playable } of entries) {
      localStorage.setItem(`deck_${id}_name`, name);
      localStorage.setItem(`deck_${id}_yojo`, JSON.stringify(yojo.map(id => ({ id }))));
      localStorage.setItem(`deck_${id}_sweet`, JSON.stringify(sweet.map(id => ({ id }))));
      if (playable) localStorage.setItem(`deck_${id}_playable`, JSON.stringify({ id: playable }));
    }
  }, decks);
}
