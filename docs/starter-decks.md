# Starter decks

Ripple ships three small decks in its code (`src/decks/starterDecks.ts`), so someone with no card
file can start at once, offline. Empty Today and the Import screen offer them.

| Deck           | Cards | Direction         |
| -------------- | ----- | ----------------- |
| Spanish basics | 40    | Spanish → English |
| French basics  | 40    | French → English  |
| World capitals | 40    | country → capital |

## Source and licence

The three word lists were written for Ripple in December 2026. They weren't copied from any
published list, course or dataset. They hold common basic vocabulary (greetings, numbers, food,
home, everyday verbs) and country–capital pairs: facts and ordinary dictionary meanings, which
aren't protected expression, so no third-party licence applies to them.

The repo has no LICENSE file, so no licence is granted for these lists either: as for the rest of
the code, all rights are reserved by default.

## How each list was checked

- **Translations:** the standard dictionary meaning of each word, checked pair by pair before
  merging.
- **Capitals:** the seat of government as commonly listed.
- **Left out, by rule:** any country whose capital is split, moved, being moved or disputed. For
  example Bolivia, Chile, Côte d'Ivoire, Benin, Egypt, Eswatini, Indonesia, Israel, Malaysia,
  Myanmar, the Netherlands, South Africa, South Korea, Sri Lanka, Switzerland and Tanzania.

## Answer convention

A word that's well known is typed in full. Typing accepts alternatives ("dog, hound"), but each
starter card keeps one plain answer, so multiple choice never shows a list. So:

- English backs have no article and no "to": "eat", "house", "thank you".
- Fronts keep their article ("el perro", "la maison"), so gender is learnt with the word.
- A back is the plainest single answer, with no comma, slash or brackets. Capitals are written as
  commonly named in English: "Washington", "Mexico City", "Reykjavik".

## Adding a deck to the phone

A deck is added like a paste, with two differences:

- **Words you don't have yet** become cards made in the app (an `app-` id), tagged with the deck's
  name. A file import never offers to archive them.
- **A word you already have**, from a file, a paste or another deck, only gets the deck's name
  added to its tags. Its back, notes and progress stay as they are, and an archived card stays
  archived.

Adding the same deck again changes nothing.

## Changing a deck

Edit `src/decks/starterDecks.ts`. `src/decks/starterDecks.acceptance.test.ts` checks the rules
above for every deck:

- 30 to 50 cards;
- unique fronts and unique backs;
- no empty field, and no comma, slash or brackets in a back;
- the same back for a front that two decks share.

Changing a front later adds a new card the next time someone adds the deck, because a deck matches
cards by front. So get fronts right first time.
