# Ripple

A personal flashcard app for iPhone: an installable, offline web app with spaced repetition and
short daily games. Cards are pasted or imported on the phone and stored only there, never in this
repo.

Live: https://jmeric15.github.io/ripple-cards/

## Card data stays out of git

`.gitignore` blocks `*.csv`, `*.tsv`, `*.txt`, `*.apkg` and `*.ripple.json` backups. Don't
force-add them: the repo is public.

## Development

Needs Node 24 (`nvm use` reads `.nvmrc`).

```sh
npm ci            # install
npm run dev       # local server at http://localhost:5173/ripple-cards/
npm test          # unit tests (Vitest)
npm run lint      # ESLint + Prettier check
npm run format    # apply Prettier
npm run build     # type-check and build to dist/
npm run preview   # serve dist/ at http://localhost:4173/ripple-cards/
```

TypeScript is pinned to 6.0 because typescript-eslint 8 doesn't support TypeScript 7 yet.

## Design system

Every colour, type size, spacing, radius and motion timing lives in `src/design/tokens.ts`, for
light and dark mode. A Vite plugin (`src/design/themePlugin.ts`) writes them into `index.html` as
CSS variables and as the theme-color tags, and the web manifest reads the same palette, so a
colour change is a one-file edit (`public/icon.svg` is the one exception: an SVG file can't read
the tokens). `src/design/tokens.test.ts` checks every text and graphic colour pair against the
WCAG contrast minimums in both modes. The `growth*` tones (a teal tint, its edge, ink and line) are the
Since you started card's progress colours; `src/design/growth-tokens.acceptance.test.ts` checks
their pairs.

Type uses `ui-rounded`, which is SF Pro Rounded on iPhone, so there is no web font to download.
Dark mode has its own palette, designed rather than inverted.

Only `transform` and `opacity` animate, so motion stays smooth on a phone. Every animation has a still version for the phone's Reduce Motion
setting. `src/design/motion-rules.test.ts` checks both rules across the CSS.

Shared components live in `src/design`. UI icons are copied from Phosphor (MIT licence, in
`src/design/icons/`).

## Today

**First run**: the first time Ripple opens with no words, it says hello, then asks for a **Daily
goal**, one of six levels: Ultralight 5, Light 10, Regular 15, Keen 20, Intense 30 or Hardcore 45
minutes (default Regular, 15). Each level shows its name, its minutes and its estimate of new words
a day and words in 6 months, and Intense and Hardcore say how far reviews grow within 3 months
(estimates from a model learner; the app learns your own pace as you go), over **How it
works**: reviews come first, and new words fill the time left, up to the chosen level's most a day.
VoiceOver reads each level as one phrase ("Hardcore, 45 minutes, About 19 new words a day …"). Settings can change the goal later. Three short screens follow:
rounds by level, the levels' games and "done for today", the first two with **Skip**; **Pick your
words** ends on the empty Today, with the starter decks, Paste a list, Add a word, Restore a backup and Import cards.
It's shown only once, finished or skipped.

The first time Ripple opens each day (local midnight to midnight), it fixes that day's queue:
every card due today (after time away, at most 50 of the overdue ones), then new words in import
order that fit a daily time goal. Reviews come first, each timed at your own pace for its game
(below), else a guess by game (8 to 15 seconds); new words fill the minutes they leave, 5 at a time (one Matching board, about 20 seconds a word),
up to the goal's most a day (5 for Ultralight, 10 for Light, Regular and Keen, 15 for Intense, 25
for Hardcore), and none when the reviews fill the goal or while overdue cards wait. On Ultralight
that's 5 a day at first, then, as reviews grow, about one board of 5 every two or three days. The goal is set in Settings, one of six levels:
Ultralight 5, Light 10, Regular 15 (the default), Keen 20, Intense 30 or Hardcore 45 minutes; an
earlier New cards per day carries over as its goal (0–4 → 10 min, 5–10 → 15, 11 or more → 20), and is no longer kept once Settings saves
anything. With words left to learn, a day away counts
as missed for the streak. Cards imported later that day wait until tomorrow, so a finished
checklist stays finished; the one exception is a first import into an empty app, which gets
today's new cards.

**Your own pace**: the times come from your own answers. For each level's game (multiple choice,
Spell the word, typing with a hint, typing), Ripple takes the median time from one answer to the
next over the last 14 days, today left out; a pause of over a minute is a break and doesn't count.
Once a game has 20 timed answers that way (21 answers in one sitting, since a sitting's first answer
has nothing before it), its pace replaces the guess; until then the guess stands. New words always
count at the guessed 20 seconds a word, since their introductions aren't timed. The daily goal and
the rows read the same pace, so it doesn't change during the day.

Today has no app bar, so its content starts at the top of the screen; the other screens keep the
"Ripple" bar, which slides in and out with them. Today opens with **Words mastered**, which shows how many of your words (every deck; archived ones left out)
are at Master, "412 of 590 words", over a gold bar, and, once the review log is read just after Today
shows, "+21 this week": the words that reached Master since Monday and are still there, the same
number Stats' Your week calls learnt (none shown when it's 0). Then the **Today** line, "36 cards left
· 13 min" ("30 cards done" on Day complete; VoiceOver reads it as "Today's job"), with the streak
(below) on a row of its own under it, sits over the card of the rounds' rows (below). On Day complete
a card under the Today line says **Day complete!** and confetti bursts from it. Under the rows, three
shortcuts open Words (the Word list), Add (a word) and Stats. On a day with nothing due the Today line
holds just "Today" and the streak, over a card where a sleepy Pip says **Nothing due today**, then the
card of the level rows (below; none when no level has open words), and the shortcuts sit under it (and under Since you started, once a
word has been met). Once a right answer starts a run, the card says **Best run so far: N** under the rows:
the longest run of right first answers today, in the order given. Lower down, once a word has been
met, **Since you started** (a teal card, dated from the first
day record: "SINCE YOU STARTED · 13 DEC") shows the words met in large type, three tiles (right
answers, mastered words and the best streak), and, once two full weeks have passed, a growth line of
the words met by the end of each week (VoiceOver reads it as one sentence, "Words met by week since
13 December: 4 in week 1, 30 in week 3"). Then, once the day has
an answer, **Today so far** shows the cards answered today, the right answers, the steps today
(Journey's "+N today") and the best run (in coral). Then **This week** draws a bar for
each of the last 7 days, today's in coral, with "N cards in the last 7 days" (VoiceOver reads one
sentence, "Cards per day, last 7 days: Thu 12, …, Today 9"); the bars grow in once, not with Reduce
Motion. Once a calendar week (Monday to Sunday) is complete, a gold line under the bars sets this
week's cards since Monday against the best week: "40 cards since Monday; 107 more for your best week
yet (record: 146)", then "Best week yet: 147 cards since Monday." On a day with nothing due neither
card shows. At the bottom are plain tiles: Backup, which says when this phone last saved one ("saved N
days ago", or "never saved"), Import cards and Settings. With no words yet, or every word archived,
there are no shortcuts; the tiles are Add a word, Word list (with archived words), Restore a backup,
Import cards and Settings, and the short last row is centred.

**Add to Home Screen**: in a Safari tab (or another browser's) on iPhone or iPad, never in the
installed Home Screen app, Today starts with a card, **Add Ripple to your Home Screen**, above the
rounds: why (full screen, offline, and Safari's clean-up of sites you haven't visited lately doesn't
touch it), then the steps: tap Share (on iOS 26 and later it may be under ⋯), Add to Home Screen
(Edit Actions adds it if it's missing), keep Open as Web App on if it's shown, then Add. The Home
Screen app starts empty, its storage separate from the tab's, so with words in the tab the card
offers **Save a backup** first, to restore in the Home Screen app (Restore a backup on its empty
Today, after the welcome). **Not now** hides the card for 7 days on this phone. An app's built-in
browser (a link opened in an email app) can't add to the Home Screen: the card says to open the
page in Safari. Android and computers get no card.

The checklist is a learning path: the game depends on how well each card is known. Today's cards
make a round for each level, in this order: New words, Recognise, Sort, Build, Recall and Master,
started in any order. Sort holds the Recognise words that swipe, split off when Recognise has over
15 cards and each part at least 4, and a round of under 4 reviews joins the review round before
it (never Sort), or, if it comes first, the next one, whose name it takes. Inside a round each game is a stage: multiple
choice, then Pick the word, then Swipe true or false, then Spell the word, then Sentence builder, then typing with a hint, then Fill the gap, then typing, and a card such as
**Next: Spell the word** or **Next: Typing** marks each change.

The rounds card lists Recognise, Build, Recall and Master every day, in that order, whatever is
queued (with Sort only when Recognise splits, and New words as above), so each level is always in
the same place. On a day with nothing due the rows show too, under the Nothing due card, so every
level can still be practised; they're left out only when no level has open words (every reviewed
word archived or in a paused deck). A level with a round reads as that round until it's done; then
it keeps its green ✓ and reads "Done · 11 of 12 right" in its games' place, and when the level has
words it becomes a button with **Practise ›** (Sort's done row reads the same but never practises:
its words are Recognise's). A level with nothing due reads "Nothing due · N words" with
**Practise ›**, N counting its open words (not archived, not in a paused deck) less any with a card
still waiting in today's rounds; a level whose few due cards joined another level's round still
offers **Practise ›** and says where they went ("2 due in Build · 4 words"; the count grows as those
cards are answered, to "Done in Build · 6 words"), and those cards stay in that round. A level with no words is a grey "No words here yet" row, not a button; one whose every
word has a card (either direction) still waiting in today's rounds reads "Words in today's rounds",
not a button, until they're answered. **Practise ›** plays up to 10 of the level's words, the
hardest picked as Practise weak words picks them (slipping words first, then the least stable),
leaving out any word with a card waiting in today's rounds; each plays in the level's own games as
Review ahead deals them, in the games' order. Practice saves nothing: no schedule, answer log,
Stats, steps or Journey change, and it never counts towards cards left, minutes, Day complete or
the streak. A practice row shows no minutes and never gets the coral up-next ring, and a note under
the rows says practice saves nothing. VoiceOver reads each row as one phrase: "Practise Recall —
nothing due, 9 words", "Practise Recognise — done, 11 of 12 right", "Master — no words here yet".

Every card that falls due today stays in the day; after time away, at most 50 overdue cards join
each day, most overdue first, and the rest wait for the days after by the same rule. While any
wait, no new words come: not in the day's queue, not by a longer daily goal, and not as extra
words once the day is done (that card says "New words wait until you've caught up."). The Today card
says how it's going:
"Catching up: 50 today, the rest over the next 3 days".

- **Review, multiple choice**: cards whose last gap was under 3 days (Recognise). A card whose
  example holds its word plays Pick the word instead, when its deck has the words to offer; a
  back-to-front card never does. About half the forward ones, drawn by day and word, play Swipe true
  or false instead (even when their example fits), when another word offers a false meaning for
  each and 2 or more in the round do; a back-to-front card never swipes.
- **Review, Spell the word**: cards whose gap has grown to 3 days or more (Build). A word that makes
  no puzzle (over 20 letters, or one letter repeated) plays multiple choice instead, and so does a
  back-to-front card.
- **Review, typing with a hint**: cards whose gap has grown to 7 days or more (Recall). A card whose
  example holds its word plays Fill the gap instead, and one whose example has 2–8 words (not all the
  same) Sentence builder; when both fit, one is picked for the day.
- **Review, typing**: learnt cards, whose gap has grown to 21 days or more (Master, the "Mature"
  count in Stats).
- **New words, matching pairs**: cards seen for the first time. **Test it first** comes before the
  round: for each new word, type its meaning, or tap **Show me, it's new**. Typed right first try,
  the word is saved as "knew it already" (next in about 8 days), and the next new word takes its
  place and is asked after the rest, for up to 10 known words a day. One slip (or a miss you re-mark
  with **I was right**) counts as known, saved as right; it doesn't free a place. A miss, or Show
  me, saves nothing: the word is taught in the round. A word whose meaning was shown isn't tested
  again that day, even after a reload, and back-to-front cards skip the test. Stop leaves the test;
  what you answered is kept. The round then shows each word left with its answer (and any example or
  notes); "Got it" moves to the next, and the game starts after the last. The intro isn't scored. A
  round reopened after Stop introduces only the words not yet answered.

Each card's game is fixed when the day's queue is built, so answering a card never moves it to
another row that day. Between rounds the rows can regroup (an edit, a longer daily goal,
archiving or pausing, Back to front, a re-key); nothing answered is lost. Each row starts with a
circle in its level's colour holding its mark (1, 2, ⇄ for Sort, 3, 4, 5), then the round's name, **Recognise**, over its games in play order, in short words ("Choice ·
Pick the word · Swipe"; a More new words round names its one game, such as "Matching"), and on the
right its cards and their time at your own pace (above) in whole minutes, rounded up: "10 · 2 min"
(VoiceOver: "10 cards · 2 min"). The Today line's minutes are the whole day's time rounded up
once, so they can be under the rows' sum: three 20-second rounds read 1 min each, and 1 min in all. A finished round's circle is a green ✓ and it says, in green, how many cards
were right first time: New words' on the right, "9 of 11 right"; a level's in its games' place,
"Done · 9 of 11 right" (above); the round to do now has a coral ring and **Start ›** in
place of its count (a More new words round shows its game's icon on New words' grey). Tap a row to
start or continue its round; VoiceOver reads it as one button, "Start Recognise — Choice · Swipe, 10
cards · 2 min", adding ", up next" for the round to do now. The New words row says why it holds what
it does: it's named by its count, "5 new words" (Test it first's replacements included), over "Fits
your 15-min goal" while the goal leaves room for them (its game, if a shorter goal kept today's
words). When words wait to be learnt but the day has none, an inactive first row (grey, not a button,
not counted) says **No new words today** over why: "Reviews fill your 15-min goal", or "New words wait
until you've caught up"; VoiceOver reads it as "No new words today — Reviews fill your 15-min goal".

A round with some cards answered says "3 of 8 left · 1 min" (**Continue ›** on the round to do now;
VoiceOver: "Continue Recognise — …"); inside, its line names the level, "Recognise · N left".
Continue asks the cards you haven't answered, then the ones you missed that were still waiting to be asked again when you
pressed Stop; those are kept for today only, and only while the app stays open. Asking a miss again
never changes its schedule, so once every card in a round is answered the row is done and any miss
still waiting is dropped.

Under the rows, **Your words** shows the whole deck (archived cards left out) by level, as five tiles:
each level's count on its colour over its name. A word's level comes from the gap its last answer gave it:
**Meet** (never answered), **Recognise** (a gap under 3 days), **Build** (3 days or more), **Recall**
(7 days or more: the words reviewed by typing with a hint) and **Master** (21 days or more: learnt, the "Mature"
count in Stats). Build words are reviewed by Spell the word. Master stays at 0 for your first
three weeks. With two or more decks, chips above the tiles (**All**, then each deck, paused ones
included) choose whose words the card counts; the chosen chip is filled, and Today keeps the choice
until the app closes. At the foot of the card, **Your journey** opens the Journey screen.

The journey's stops count steps. A word earns one step for each level it
reaches above Meet, each level once and only by a right answer (a wrong one never takes a step back),
and archived words still count. The steps lead past named stops: Drop (20 steps), Puddle (60), Stream
(120), Brook (200), Pond (300), Lake (420), River (560), Bay (720), Sea (880) and Ocean (1,050), then
Ocean 2, Ocean 3 and on, every 150 steps. At 10 new words a day the first stop comes on about day 3
and the next every few days. The steps gained since the day began show on **Your journey** as
**+14 today**, once there are some.

The Your journey button opens **Your journey**, a screen with your steps and a bar from the last stop reached to
the next (with "+14 today" once today's answers have gained some), what a step is, the five word
levels (what each means, the game it plays and how many of your words are at it), and the stops:
each one reached with a gold ✓, the next with the steps to go, and the rest up to Ocean (or on to
the next stop past it). Back returns to Today.

- **Multiple choice** (when the deck has at least 4 different backs): pick the back from 4 options,
  the other 3 taken from other cards. A right pick counts as known but hard (spotting an answer is
  easier than recalling it, so the card comes back sooner than after a typed answer), and a wrong
  pick as "didn't know"; the answer log keeps the option you picked. With fewer backs, these rounds are flip cards: "Knew it" and "Didn't
  know".
- **Pick the word** (forward Recognise words whose example holds the word, unless they swipe): the example with the word
  blanked out and the meaning under it; pick the word that fits from 4 words of the same deck. The
  other 3 have other meanings, are shaped like the word (as many words, a capital and punctuation
  only when it has them) and aren't already in the example. A right pick counts as known but hard,
  as for multiple choice, and a wrong pick as "didn't know"; the answer log keeps the word you
  picked, and a missed word comes back at the end of the stage. A deck without 3 such words plays
  multiple choice instead, and so does a back-to-front card, a word edited so its example no
  longer holds it, or one whose example also holds it in another case (a capital starting a
  sentence), which no blank could hide.
- **Swipe true or false** (about half the forward Recognise words): a word and a meaning, "perro means dog";
  swipe the card right for True or left for False, or tap **True** or **False** (as VoiceOver does).
  The card follows your finger and tilts with it; a short drag springs back and answers nothing, and
  the page still scrolls up and down. With Reduce Motion on the card still follows your finger, but
  without the tilt, the spring or the slide-in. Each word is asked twice, once with its meaning and once with a false one (another word's, from
  the same deck where possible, never one that is also right), spread out so the same word never
  comes twice running while another waits. Both right counts as known but hard, as for multiple
  choice; after each right answer the next card slides in and VoiceOver reads "Right — perro means
  dog" or "Right — perro doesn't mean cat". A wrong answer counts as "didn't know" at once: "Not quite — perro means dog" with the example and
  notes waits for **Next**, the word's other question is dropped, and the word is asked twice more
  at the end of the stage; the answer log keeps a false meaning you accepted. There's no timer.
- **Typing**: type the back. A back with alternatives accepts any one of them: parts split by `/`
  or `;`, or by commas when each part is one or two words ("dog, hound", "to run, to jog", but not
  "Hello, how are you"), and words in brackets may be left out ("(to) run" accepts "run"). A slash
  always splits, so "km/h" also accepts "h"; a separator inside brackets, or a comma inside a number
  ("1,000"), doesn't. Otherwise case,
  accents, other punctuation and spaces are ignored ("x ray" matches "x-ray"), unless Settings says
  accents must match. й always counts as its own letter (as in Russian); ё matches е unless accents
  must match. Against a part of 5 or more letters, one slip (a missing, extra, wrong or swapped
  letter) counts as known but hard; anything else that doesn't match counts as "didn't know". A
  right typed answer counts as known. After a typed miss (not a blank one, nor a word asked again),
  **I was right** marks it known but hard instead: it counts as right first time, as a slip does,
  and it isn't asked again.
- **Typing with a hint** (Recall words): as Typing, with a hint line under the word showing the
  first letter of each word and a dash for every other letter (`p _ _ _ _`, `t _   g _   o _ _`, with
  a wider gap between words; for a back with alternatives, its first one; an answer with no letters
  gets no hint and counts as plain typing). VoiceOver reads it as "5 letters, starts with p". A right answer counts as known
  (the hint gives the shape, not the word), one slip as known but hard; I was right works as in
  Typing.
- **Fill the gap** (Recall words whose example holds the word): the example with the word blanked
  wherever it appears exactly as written as a whole word ("Un _____ ve otro _____."), the meaning
  under it, and a box for the word. If the word is also there in another case, as a capital
  starting a sentence ("Собака лает. Моя собака…"), no blank could hide it, so the word plays its
  level's other game. VoiceOver reads the blank as "blank". It is checked against the
  word as Typing checks the meaning (slips, accents setting): a right answer counts as known and one
  slip as known but hard, as with a hint. An example edited so it no longer holds the word plays typing with a hint.
- **Spell the word** (Build words): the card shows the meaning, and you tap the word's letter tiles
  into its slots, in order; tap a placed tile to send it back. An accented or stressed letter ("é",
  "а́") is one tile. Spaces and punctuation are placed for you, and a word with alternatives deals
  its first one. **Check** appears once every slot is filled, and there is one check: a right answer
  counts as known (putting every letter in order is recalling it), and a wrong one as "didn't
  know", showing the word. A word of over 20 letters, or one letter repeated, plays multiple choice
  instead; so does a back-to-front card at Build, since spelling it would spell the word again.
- **Sentence builder** (Recall words whose example has 2–8 words): the word and its meaning, then
  the example's words as tiles to tap into order, as Spell the word does with letters. Spaces and
  punctuation are placed for you, so a capital first word and the closing stop are clues, by design;
  a repeated word may go in either of its places. Words joined by an apostrophe or hyphen ("l'eau",
  "x-ray") are one tile, and a long word wraps inside its tile. In a script written without spaces
  (Chinese, Japanese, Thai) each run between punctuation reads as one word, so most such examples
  play Fill the gap or the hint. A right answer counts as known; a miss shows the example. VoiceOver reads tiles as "Word perro".
- **Matching pairs**: tap a word, then its match, on boards of 4–5 pairs (topped up with cards
  already done, which don't count). A card's first try counts and is saved at once: a match as
  known but hard, as for multiple choice (a miss keeps the back you tapped in the answer log); a missed card comes back at the end as a flip card, where "Knew it" counts as known. The last card on a board that still counts could be found
  by elimination, so it is asked as a flip card instead. A new-words round of fewer than 4 cards plays multiple choice (or flip cards) instead.

Answers set each card's next review date; only the first answer of the day counts. A missed card is asked once
more at the end of its round, without changing its schedule. A round whose cards are all archived
drops off the list. Left open, the app moves to the new day at midnight, or when
it comes back to the foreground.

A streak pill on the Today line counts the days in a row with the checklist finished. Today
counts once it's finished. A day you didn't open counts only if nothing was due or new that day,
each day on its own: after three days away with one word falling due on the third, the first two
count and the third is missed. One missed day in any 7 doesn't break the streak: it's forgiven and
adds nothing, and a line beside the streak says so ("1 missed day forgiven", or "Finish today and
yesterday's miss is forgiven" while that still depends on today). Two missed days in a row end it.

Every round ends with its result (the round summary): "RECOGNISE DONE" (a round of the day's name;
extras and practice say "Round done"), the score in large coral type, **9 / 11** right first time
(practice counts answers), and how long it took. Up to three tiles follow, each only when it
happened: **6 right in a row** (the round's longest run of right first answers, coral), **2 new
words met** (teal) and **4 words levelled up** (purple); the numbers pop in once (not with Reduce
Motion). Under them, a gold box says the steps those words added (**+6 steps**), with a chip per
word ("el puente · Recall"). When the round's answers pass a stop, Round done opens on that moment
instead: Pip cheering in a gold circle on a teal band, "Stop 4 · 200 steps", **You reached Brook**
and the next stop. Each stop is celebrated once, by the round that passes it. Practice levels
nothing up, so it shows neither.

Finishing the round that completes the day shows "Day complete!": confetti bursts out from the
day's card and the streak number pops as it ticks up, plus a short buzz where the browser can
vibrate (Chrome on Android; iPhone Safari can't). With Reduce Motion on there is no confetti, pop or
buzz.
Under "Day complete!", a line counts the new words answered today, Keep going's included: "3 new
words met today": met means answered, Test it first's known words included; Stats calls a word learnt once its gap
reaches 21 days. A **Tomorrow** card under the day's job (and under Keep going) says how many cards
tomorrow's queue would hold as things stand, reviews due by then plus its new words: "About 12
cards", or "Nothing due tomorrow".

**Keep going**: once the day is complete, a card under the rows offers tiles, each saying what it
does and its minutes. **Learn 5 more words** (up to 5, or as many as are left) takes new words beyond
the day's cap: it starts Test it first over them, then a round of the words not known, introduced and played like any New words round. It stays on Today as a **More new
words** row; leave it with some words answered and its Continue picks it up again, and the card comes back once it's
finished. The day stays done: the streak and "Day complete!" don't change, and leaving
the round doesn't celebrate again. Each word you learn this way comes back for later reviews like
any other, so it adds to the days ahead. A day with nothing due has no checklist to finish, so it
offers no Keep going.

Its **Review N cards ahead** tile comes first: up to 10 cards due by the end of tomorrow that
today's lists don't hold, soonest due first, in both directions. Each plays its level's game
(back to front, or for a word that makes no puzzle, Build plays multiple choice; back to front,
Recall plays the hint), timed at your own pace. Each answer is saved like any other,
so it counts in Stats, Today so far and the best run, and a card answered ahead is not asked again
today. The day stays done, with no second celebration, and the tile shows while catching up too.
Tomorrow then has fewer reviews and usually fewer minutes: the daily goal may spend some of the
time they free on new words (in fives, up to the goal's most a day, none while catching up). Leave the round
with Stop or a reload and the tile picks again: the cards not yet answered, soonest first, topped up
to 10, so a miss waiting to be asked again isn't kept. Answering ahead can leave tomorrow with
nothing due, though new words, a card you missed or cards held back while catching up still fill
it; a day with nothing due keeps the streak and offers no Keep going.

Its **Practise N weak words** tile shows once you've reviewed some words, timed at your own pace
for multiple choice and typing: up to 10 of the words you find hardest: the words that keep slipping first (see Stats), then the least stable
(ties: the most missed), words from today included. Each is asked as multiple choice, then a **Next: Typing** card marks the change and
each is typed. A miss is asked once more, in the same way, at the end of its pass: a
multiple-choice miss comes back before the typed pass. Nothing is saved: no schedule, log entry
or answer, so the streak, Stats and the counts stay as they were, and Round done counts
answers rather than cards. The card hides only once there's no new word left and no word has been
reviewed yet.

Its last tile, **Words you mix up**, offers the pairs of words you confuse. A wrong answer that
names another of your words links the two: a wrong pick in multiple choice, Pick the word or
Matching pairs, or another word's meaning swiped as true. A pair shows once it's been picked twice
or more in the last 30 days, the most picked first, up to 5 pairs, timed at your own pace for
multiple choice. The round asks each of their words front to back as multiple choice with its
partner's meaning among the options, and a miss once more at the end; a word paired with more than 3
others gets its first 3 partners' meanings. Pairs sharing a meaning or a word aren't offered, nor
are pairs with a word archived, deleted or in a paused deck, and with fewer than 4 different
meanings among your words the round plays Flip cards, as all multiple choice does. Nothing is saved,
as in practice: Round done counts answers and nothing celebrates. A reload or a round's end reads
the pairs again, so today's picks count on return.

When the open decks have no new words left, Today says so in a note after its rows (or after
Nothing due today), with an **Add words** button: "You have no new words left." for My words,
"Spanish has no new words left." for one other deck, or "Your decks have no new words left.".
Paused decks aren't counted, and a deck with Back to front on isn't out while a back-to-front
card waits, or while a word not yet met will bring one. Three days before they run out (when the
new cards still to come would last 3 days or fewer at your goal's typical day: about 2, 4, 6, 9, 12
or 19 new words for a 5, 10, 15, 20, 30 or 45-minute goal), the note says "Spanish basics runs out of new words in 2
days." instead, with the deck in bold. The New words row then says "8 left in Spanish basics" in
place of its games or why its words fit; while overdue cards wait for a catch-up share, or while
reviews fill your goal (no new words come on those days), there's no such warning. **Add words** repeats the note's line and offers its rows. **Next 50 common words**
(tagged Best next step) adds the next 50 words you don't have yet from a list of 250 common Russian
words built into the app, into your Russian deck: the open deck whose words are mostly Russian, the
biggest if there are several (shown while such a deck has list words left). Its status then says
how many were added, the row goes until the next visit, and Back reloads Today. Back to front opens
Decks to ask your met words the other way round (shown while some open deck with met words has it
off), Import or paste a list and Starter decks open Import, and Add with AI shows its steps. New
words still come 5 at a time, inside your daily goal, and adding nothing leaves days of just
reviews: the streak still counts.

**Add with AI** opens three steps. **Copy the request** copies a request asking an AI chat for 50
common words not in the file yet, each with one short example sentence that holds the word exactly
as written. A **Share … as CSV** button per open deck sends the chat that deck as a file: words
only, as the line under the buttons says; pictures stay on this phone. **Import
the file** opens Import for the file the chat sends back. At Add to a deck, choose the deck you
shared: the request asks the chat to keep the header row and every word's id, so the import updates
your words by id, keeping their progress, and offers none for archiving. A word the chat repeats is
added as a second card, but for a word imported without ids the chat's version replaces yours (the
import lists it under Repeated cards), so check the import's count. If the chat can't send a file,
ask it for just the new words, one per line like "кот – cat", and paste them at Import or paste a
list, choosing the deck. Added words join tomorrow's new words, or come today through Keep going's
**Learn 5 more words** once a day with rounds is done (not on a day with nothing due); while
overdue cards wait for a catch-up share, new words wait too.

Pip, Ripple's brain mascot (drawn for Ripple), also reacts to each multiple-choice or typed answer: a proud nod when
it's right, and an encouraging tilt and wave when it's wrong. With Reduce Motion on it keeps the
pose without moving.

**Stats** (from Today) opens with **Your week**: this week so far (Monday to today) and last
week, each with the words learnt that week (words with a gap of 21 days or more at the week's end
that hadn't one when it began, from the saved answers; a word last answered before milestone 3
counts once it's next learnt), its accuracy and its best day (the day
with most answers, the earliest on a tie; "Today" when it's today). It covers every deck and
both directions of a back-to-front deck for accuracy and the best day, while words learnt counts
words. Under it, Stats shows the streak and how many answers were right over the last 30 days.
Hard answers (a right pick or match, a one-slip typed answer) count as right. It also counts cards by state: new, learning (an
interval under 21 days) or mature (21 days or more). Below that are the reviews due on each of
the next 7 days (today's counts every overdue card, even those waiting to catch up), and a heatmap of answers per day over the last 12 weeks, each group in its own
card. Between the counts and the forecast, **Words learnt** charts how many words were learnt (a
gap of 21 days or more) at the end of each day over the last 30 days, with how much that changed;
until a word gets there it says the chart starts flat. It's rebuilt from the answers saved since
milestone 3, so it can fall short of the Mature count for a card re-keyed by an import before
milestone 5 (its earlier answers keep the old key), answers restored from an older backup, or a
phone clock that went back. With two or more decks, a **Deck** picker above the counts (All each
time Stats opens) narrows the card counts and Words learnt to one deck. Both go by each word's deck now, so a
word moved into a deck counts there on every day of the chart; the streak, accuracy, forecast and
heatmap always cover every deck.

**Words that keep slipping** (on Stats, after Words learnt) lists the words you've missed twice
or more since their first answer and haven't learnt since (a gap of 21 days or more takes a word
off), most slips first, with each word's meaning and "3 slips". It shows 10, then "and N more".
They're the words **Practise N weak words** starts with, so like Practise it leaves out paused
decks' words (it says so when those are all there is), and it follows the Deck picker.

**Import cards** (from Today) reads a .csv, .tsv or .txt file, or an Anki deck (.apkg), then shows
how many cards it added,
updated and left unchanged. Cards on this phone that aren't in the file are folded behind
**Show N cards**, with **Archive these N cards** below for a file that replaced them. A file that
adds or drops an id column moves each matching card to its new key, and its progress, today's
answers and its answer history move with it.
After reading the file, Import asks which deck it goes into (**Add to a deck**): the Deck field
suggests the deck at least half its words are already in, else a new deck named after the file
(`spanish-a1.csv` → "spanish-a1"), and **Your decks** lists the decks there are to pick instead.
A name matching a deck ignoring case and spacing goes into that deck. Only the deck it's imported
into is checked for cards not in the file, and a word already in another deck isn't changed (each
word lives in one deck): the report counts them, with **Move them into <deck>** to move them and
take the file's wording. Words imported before decks are all in My words, so one tap moves them.
In a file read as a table (.csv, .tsv, or a .txt with columns), a row whose first cell starts with
`#` is a comment and skipped, unless that cell is in quotes (`"#1"`). Import and paste bring no
pictures: a word they update keeps its picture, and one moved to a new key takes it along.

**From Anki:** on a computer, File → Export → Anki Deck Package (.apkg); in AnkiMobile, the deck's
Export. Either setting of "Support older Anki versions" works. The file is read on the phone (the
audio in it is never read, so a deck with lots of it reads as fast). Each note's first field becomes
the front and its second the back, as plain text; its other fields go into notes, and its tags come
too. The deck step shows the first three words as they'll import, with **Swap front and back** for
a deck that puts the meaning first, and suggests the Anki deck's name (`Russian::Basics` →
"Russian · Basics"). Left out, and said so in the report: cloze and Image Occlusion notes, and
sounds (Ripple plays none). Pictures don't come across yet, nor does Anki's review history: words
start new. A collection over 50 MB once unpacked (a whole Anki collection, not one deck) is refused
before it fills the phone's memory.

**Paste a list** (on Import, and on an empty Today) adds cards from pasted text, one per line: the
word, a dash (-, – or —) or = with a space each side, or a colon, then its meaning (`perro – dog`). A line splits at
the earliest dash or `=`, and at `:` only when there's none, so `10:30 – half past ten` keeps its
time. A line with tabs, copied from a spreadsheet, is front, back and notes; a first line
that names its columns (`Word⇥Meaning`, `Front⇥Back⇥Example`) is a header, and the lines under it
follow its order. From Quizlet (a set you made, on the website): Export, keep Tab and New line, then
Copy text, and paste it here. Quizlet quotes nothing, so in a paste whose first line (under any
header) has a tab between the word and its meaning, a line without a tab continues the line above (joined with a space): a
definition that ran onto a second line stays one card, and the report lists each line it added to
the line above. A paste only adds: a pasted front that's already on the phone (archived or not)
updates that card's back (and its example or notes, if the line has them) and brings it back, and
nothing is offered for archiving. Its **Deck** field (My words to start, with your decks as buttons)
names the deck new words go into; a new name makes a new deck, and a pasted word already on the
phone stays in its own deck. Pasted cards get
an id of their own (`app-…`), so a later file import never offers to archive them, and a file row
with the same front updates them without cutting them off from their history.

**Add a word** (Add on Today) opens a form with Word, Meaning, Example, Notes, Picture and Deck; Word and
Meaning are needed. Deck starts at My words (when editing, the word's deck), with your decks as
buttons under it; typing a new name makes a new deck. Changing it moves the word, keeping its
progress and history. If that deck is paused, the form says so: its words wait until it's switched
back on. A word that's already on the phone is refused with its name, and an archived
one says to bring it back from the Word list. A word added once today's queue exists
joins from tomorrow; on a Today with no queue yet, it joins straight away.

The form's **Picture** gives a word one picture. **Add a picture** opens
the iPhone's choice of Photo Library, Take Photo or Choose File (Files). Ripple makes a small copy
on the phone, its longest side 512 px, as a JPEG of about 30–50 KB, upright as the photo was taken
and white behind any transparency, and shows it in the form with **Replace picture** and **Remove
picture**. Nothing is stored until **Save**: Cancel keeps the word's picture as it was. A file
that isn't a picture Ripple can open is named in a message instead. Edit word in a round and in the
Word list shows the same field.

In a round, a word's picture shows with its meaning, once on each screen: under the meaning on a
new word's card, in the answer panel once you've answered, on a flip card's back, and with the
prompt where the prompt already shows the meaning (a back-to-front card, Fill the gap, Pick the
word, Spell the word and Sentence builder). It never shows on a question whose answer is the
meaning (a forward Multiple choice, Type or flip card's front), on a swipe's statement or on a
matching board, where it would give the answer away. In a round the frame is smaller than the
form's, and VoiceOver reads it as "Picture for" and the meaning. A round reads only its own words'
pictures, when it opens and again after Edit word, and lets them go when it closes.

When an answer raises a word's best level, the answer panel shows it in a chip like **Build →
Recall · +1 step** (+2 steps when it jumps two levels), and VoiceOver reads it with the result when
focus lands on Next. A wrong answer never shows one, nor a word asked again after a miss, nor
practice, which saves nothing.

A right answer moves on by itself after about a second (a typo counts as right; two seconds when the
level chip shows), so you needn't tap Next. A wrong answer waits for Next, so the right one can be
read; so does one re-marked with **I was right**. A tap on the answer panel during the pause holds
it there, so Edit word stays in reach, and so does opening Edit word. **Move on after a right answer** in Settings turns this off.

**Edit word** sits under Next in the answer panel of a multiple-choice or typing question. It opens
the same form for that card. Save keeps the answer you gave (it counts as given, right or wrong; in Keep going's practice nothing is recorded, as usual) and
the next card follows; Cancel goes back to the answer panel. If you missed the word, it's asked again
later as you edited it. Editing a word keeps its history. A word from a file whose front you change
gets an id of its own, so re-importing the old file brings the old front back as a new card.

A word missed 4 or more times after its first answer is stuck (each direction of a back-to-front
word counts its own misses). Its 4th miss, and every miss after, shows a note above the buttons,
"This is your 4th miss of this word" (that miss's number) over "An example, a hint or a note often
makes it stick.", with **Fix this word** beside Next in place of Edit word: it opens the same form.
A word asked again after a miss doesn't show it, and Practise, which saves nothing, shows it only
for a word already stuck. The note shows wherever Edit word does, so not in Swipe true or false,
Matching or flip cards. Stuck words come first in their stage of each level round, and the rest
follow, both in today's order; Swipe true or false deals them first too. Words that keep slipping
(Stats, Practise) still start at 2 misses.

**Undo** sits at the end of a round's header, beside the progress bar, once an answer in the round
has been saved. It takes back the last answer: the card's next review date and level go back to what
they were, its log entry and the day's answer for it are removed, and the card is asked again from
the start (a missed card's re-ask goes too). It's there until the next answer, and not on a matching
board (each match saves at once), after a swipe, nor in Keep going's practice (nothing is saved
there). Round done
shows it too, as **Undo last answer** under Back to today: it brings the round back to that card.
New words already shown before their round stay shown. If another tab has changed the card since,
Undo says so and goes.

**Word list** (Words on Today, or a tile once every word is archived) lists
every word with its meaning, its next review (Today, New, Catching up, Tomorrow, In N days, or a date) and its
level as a coloured chip under it (Meet, Recognise, Build, Recall or Master). The chip shows the
level now, as Your words counts it: after a word is forgotten it can be below the best level that
already counted for steps. In the Word list a word with a picture shows a small picture mark (an
icon) after the word, never the picture itself, and VoiceOver reads it as "has a picture".
Search matches the word or its meaning, ignoring case, accents and punctuation ("cafe" finds
"café"). Tap a word to edit it; the form also has **Archive word**. Archiving takes the word out of
practice and shows "Archived …" with **Undo** under the search field; archived words sit in their
own section with **Unarchive**. Words are never deleted: an archived word keeps its history.

**Decks** (the Decks button on the Word list) lists every deck, My words first, with how many
words it has (archived words not counted). **Rename** changes a deck's name for all its words,
archived ones too. A name another deck already has is refused ("A deck called Spanish already
exists"); changing only the case or spacing of a name is allowed.

**Pause** on a deck keeps its words out of your days until you switch it back: they don't come
up as reviews or new words, and today's job leaves them out at once. **Study only this deck**
pauses every other deck, and **Study all decks** brings them all back. Pausing never costs your
streak: a day whose open words are done counts, and a day with every deck paused counts too.
Switching a deck back on adds its words due today to today (its overdue ones within the day's
catch-up), and the new words the day's goal leaves room for once those reviews are in. Today
shows "2 decks paused" (or "All
your decks are paused"), which opens Decks; the Word list says "Paused" for those words.
Paused decks are this phone's choice, like Settings: a restore keeps them as they are.

**Back to front** on a deck asks its words the other way round too: you see the meaning and give
the word. Each word you've met gets a back-to-front card with its own schedule and level, labelled
"Back to front" in a round; any word of the deck with the same meaning counts as right. Ones
already started come with your reviews when due. New ones join a day's list, inside the day's new
words, only once every word not yet met (in all your open decks) has come up. In time it about
doubles that deck's reviews, and the Decks screen says so when you switch it on. Today's list is
kept, and Keep going and extra new words stay with words, so back-to-front cards first come in the
next day's list; switching it off leaves them out of today.
The day's work (rounds, cards left, Day complete, the streak, accuracy, the Stats forecast) counts
both directions, while levels, steps, words met and the Word list count words. Past days are
judged with the decks switched on now, so switching can change the streak shown. Back-to-front
progress is in your backups; the switch, like Pause, is this phone's choice.

**Share as CSV** on a deck with words sends them through the share sheet (Files, Mail, AirDrop),
or downloads them where a browser can't share files, as `<deck>.csv`: one row per word (archived
words left out) with the columns `id,front,back,example,notes,tags`, tags joined with `;` (a `;` or
`|` inside a tag becomes a space). Import reads it back: on this phone it suggests the same deck
and finds every word already there; on another phone the words keep their ids, so a later import
of the same file updates them. It holds words only, with no pictures (the status line says so:
pictures stay on this phone); a backup keeps their progress and pictures.

**Starter decks** (on an empty Today, and on Import, each an outlined button): Spanish basics,
French basics and World capitals, 40 cards each, shipped in the app so they work offline. One tap on an empty Today adds a
deck and shows its first round. Its new words go into their own deck, named after it. A word you
already have only gets the deck's name as a tag; its wording, deck, progress and archived state
don't change. Sources, licence and the answer convention are
in [docs/starter-decks.md](docs/starter-decks.md).

## Settings

**Settings** on Today sets the **Daily goal**, one of six levels: Ultralight 5, Light 10, Regular
15 (the default), Keen 20, Intense 30 or Hardcore 45 min, with − and +. The stepper shows the
level's name over its minutes and sits under the row's hint at every width; under it, the row
shows the goal's estimate and, on Intense and Hardcore, that reviews grow to about 120 or 190 a day
within 3 months (see the day's queue above), so changing the goal doesn't move the stepper. It also sets whether accents must match in typed answers (an on/off switch,
default off). **Sounds** (off
by default) plays a short tone with each right or wrong answer and at the end of a round, and a
sample as it's turned on; every result is still shown on screen. Tones are meant to follow the
iPhone's silent switch on iOS 17 and later. **Move on after a right answer** (on by default) lets a
right answer move on by itself after a pause; turn it off to wait for Next every time. A web page
can't tell that VoiceOver is on, so with VoiceOver, turn it off so each result is read in full
before the next card. Each change is saved as it's made. A longer goal adds to today straight away
the new words it leaves room for (Keep going's words count towards it): they join today's new
words and the rounds regroup (a day with nothing due gets them as its round), or come as a **More
new words** row once the day is done, so the day stays ticked. A shorter goal keeps today's new
words and applies from the next day. Cards imported later in the day wait for the next day, unless
a longer goal makes room for them.

**Count on the app icon** (off by default, Home Screen app only) puts today's cards left, the
Today line's "N cards left", on Ripple's icon. iPhone shows a web app's number only once it is
allowed to send notifications, so turning it on first explains that, then shows iPhone's prompt;
Ripple never sends any. With Don't Allow it stays off, and its hint names Settings → Notifications
→ Ripple, where notifications (and the icon's badge) can be turned on later; it names them too if
they are turned off there after the count was turned on. The number changes
only while Ripple is open: each time Today shows and after each answer, so it can be a day old if
Ripple wasn't opened. A finished day, or turning it off, clears it. In a Safari tab the row only
says it works in the Home Screen app.

**Daily reminder** puts a reminder in Calendar: one event every day at the time you choose (19:00
to start, in the phone's own time zone), as long as your daily goal, with an alert as it starts.
**Add to Calendar** builds an `.ics` file and hands it to the share sheet: choose Calendar if it's
there; else Mail, send it to yourself, then tap the file in the email and Add All; or Save to Files
and open it there. The Home Screen app never downloads it (a download there can leave the app
stuck); if it can't share the file, the row says to use Add to Calendar in a Safari tab, where
**Open the file** also opens Safari's calendar preview with Add All. Safari's Ripple keeps its own
settings, so an event added there lasts the daily goal set in Safari: the row says to set the same
goal there first. Nothing is stored in Ripple,
not even the time: the event lives in Calendar, which changes or deletes it. To change the time,
delete the event in Calendar with Delete All Future Events (Delete This Event Only keeps the rest),
then add it again. The event has no link: one would open Safari, whose Ripple has none of the Home
Screen app's words.

Settings are kept on this phone only: a backup doesn't include them, and a restore keeps the
phone's own.

## Backup

iOS can clear a web app's data, so save a backup now and then: **Backup** on Today, then
**Save a backup**. On iPhone this opens the share sheet (choose Save to Files); browsers that
can't share the file download it instead. The file (`ripple-backup-<date>.ripple.json`) holds
every card (with each word's best level so far), day and answer. After 14 days without a backup,
Today shows a reminder.

Backup shows how big the file will be ("2.4 MB · 37 pictures"). A backup can be up to 50 MB, the
most a restore reads. If yours would be bigger with its pictures, Backup says so and offers **Save
without pictures** instead: the file keeps your words, progress and history, but restoring it
leaves no pictures.

Today also asks once at two milestones, 50 words met and a 7-day streak, with a card in the
reminder's place: **Save a backup** opens Backup, and **Not now** also hides the 14-day reminder
for the rest of that day. Each milestone asks only once, both on one card if they arrive together,
and not at all if a backup was saved in the last 7 days. Restoring a backup counts as one saved on
the date the backup was made, so restoring an old one can bring the card up.

To restore, open **Backup** (or **Restore a backup** on an empty Today) in the installed app and
choose **Restore from a backup**. Ripple checks the file, shows what it holds (its cards, days of
history and how many pictures) next to what the phone holds now, and replaces everything only after
you tap **Replace everything**. A picture Ripple can't use is left out, and the confirm step says
how many; a file saved without pictures says so before you restore it. A backup saved by an
older version of Ripple still restores; restoring any older backup puts your progress back to
what it was then. A backup keeps the game each of the day's reviews plays, so a restored day
plays as it did; one saved by a newer version of Ripple is refused until the app updates.
Backups are version 8: each card's picture is kept with it (unless saved without pictures), each card may name its deck and keep
the word's back-to-front progress (see **Back to front**), each answer may keep the wrong option you picked, and an answer may be
"knew it already" (a new word you could type before it was taught). An
older backup, saved before decks, restores with every word in My words.

## Install, offline and updates

Ripple is an installable web app. On the first visit a service worker caches every file of the
app, so it opens with no connection; `npm run build` fails if any built file is missing from that
cache (`scripts/check-dist.mjs`). The icons are generated at build time from `public/icon.svg`.

### Install

Always install from this exact address: https://jmeric15.github.io/ripple-cards/. It is the app's
identity; installed from any other address, Ripple is a different app with no cards.

- **iPhone, Safari:** open the address, tap Share (on iOS 26: ⋯ → Share), then Add to Home Screen.
  If the sheet shows **Open as Web App**, leave it on, then tap Add. With it off, the icon opens a
  Safari tab, not the app (see below).
- **iPhone, Chrome** (iOS 16.4 or later): open the address, tap the Share icon in the address bar,
  then Add to Home Screen, leave **Open as Web App** on if the sheet shows it, and tap Add. If
  Chrome doesn't offer it, use Safari.
- **Mac, Chrome:** click the install icon at the right of the address bar, then Install; or ⋮ →
  Cast, save, and share (Save and share in newer Chrome) → Install page as app.
- **Android, Chrome:** ⋮ → Install app (older Chrome: Add to Home screen → Install). A plain
  shortcut is not the app.

Open Ripple from the Home Screen (or Dock, or launcher) once while online. "Ready to work offline"
appears once, for a few seconds. On a Mac or Android it may not appear if the site was opened in a
tab first: the app is already cached.

On iPhone, the installed app keeps its own cards, separate from Safari and Chrome tabs: cards
imported or restored in a tab stay in that tab's browser, which says so above the file picker, so
import into the installed app. On a Mac or Android, the installed app shares its cards with Chrome
tabs on the same address. Uninstalling Ripple can delete its cards, so save a backup first.

The full list of checks to run on a real iPhone (look, motion, VoiceOver, sounds and more) is in
[docs/iphone-checklist.md](docs/iphone-checklist.md).

### Offline checklist

1. Install Ripple, open it once while online (above), and import your cards or restore a backup.
2. Force-quit it and turn on airplane mode.
3. Open Ripple from the Home Screen: Today shows your checklist.
4. Play a round to the end; answers save as you go (finishing the day plays the celebration
   described under [Today](#today)).
5. Open **Stats**.
6. **Import cards** from a file saved On My iPhone (an iCloud Drive file that isn't downloaded
   can't open offline). The cards join your deck.
7. **Backup** → **Save a backup**, to On My iPhone (a copy saved to iCloud Drive uploads once
   you're back online).
8. Force-quit and reopen: everything is still there. Turn airplane mode off.

### Updates

Ripple checks for a new version when it opens and each time it comes back to the foreground. When
one is ready, "Update available" appears: tap **Reload**. If you dismiss it, the next time Ripple
is opened after a force-quit the update is either applied or offered again. Updating keeps your
cards. Never reinstall to update: on iPhone a new copy starts empty.

### Check offline locally

`npm run build && npm run preview`, open http://localhost:4173/ripple-cards/ in Chrome, then stop
the preview server and reload: the page still loads from the service worker.

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`: lint, test, build, then publish `dist/`
to GitHub Pages. Pull requests run the same checks in `ci.yml` without deploying.
