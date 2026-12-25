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

- English backs have no article and no leading "to": "eat", "house", "thank you".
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

## Common Russian words

`src/decks/commonWords.ts` holds a second built-in list: 250 common Russian words with English
meanings, for Add words' **Next 50 common words**. It isn't a deck: each tap adds to your Russian
deck the next 50 words on the list that you don't have yet.

- **Source:** written for Ripple in December 2026, in an approximate order of use, roughly most-used first.
  The order wasn't computed from a corpus, and the list wasn't copied from a published frequency
  list or course. As with the starter decks, no third-party licence applies and no credit is owed.
- **Forms:** dictionary forms (verbs in the infinitive, adjectives masculine singular, nouns
  nominative singular), with ё written where the word has it.
- **Left out:** particles with no plain English meaning (же, бы, ли, ну, вот), prepositions with no
  one main meaning (по, к, у, от, за), and the second verb of an aspect pair: one card per pair.
  The exception is говорить "speak" and сказать "say", kept as their plain meanings differ.
- **Meanings:** one plain dictionary meaning each, with the starter decks' answer convention.
  Where two words share a plain meaning, the back says the difference in plain words: вы is
  "you formal", сейчас is "right now", надо is "have to" and должен "must". есть is "there is",
  its most common use.
- **No stress marks.** A stressed front wouldn't fit a plain example sentence, so it would lose Fill
  the gap and Pick the word, and with **Accents must match** on a typed word without the mark
  would count as a typo. The cost: with no audio, the list gives no stress. Add it to a word in
  **Edit word** if you want it.
- **Words you have:** a word counts as yours when any card, in any deck and archived ones too, has
  the same front as typing compares words: case, spacing, punctuation and stress marks don't
  matter, and ё reads as е. So your own "все" also stands for the list's "всё". A front written as
  alternatives counts for each: "делать / сделать" or "делать (impf)" stands for делать. A comma
  between short words splits them too, so a phrase card "Да, конечно" stands for да and конечно.
  A bracketed note is left out the same way, so your "есть (eat)" also stands for the list's есть
  "there is".

`src/decks/commonWords.acceptance.test.ts` checks the list: 250 rows; unique fronts (as compared
above) and unique backs; fronts only in Russian letters, spaces and hyphens; backs in English, with
no comma, slash, brackets, article or leading "to". Like a starter deck's, a front changed later is offered
again as a new word, so get fronts right first time.
