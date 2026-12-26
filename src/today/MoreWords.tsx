import type { Ref } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { shareFile } from '../backup/shareFile';
import { commonWordsDeck, nextCommonWords } from '../decks/commonWords';
import { DECK_SHARE_WORDS, deckCsv } from '../decks/deckCsv';
import { useFocusOnChange } from '../design/focus';
import { Icon } from '../design/Icon';
import { describeError } from '../import/importActions';
import { plural } from '../import/ImportScreen';
import { addDeckCards } from '../storage/cards';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { backToFrontWords, openDecks, outLine } from './moreWordsRules';

/**
 * What to ask an AI chat with a shared deck: asks for new rows with an empty id so the import adds
 * them, and keeps the header and ids so it updates the words by id, erases no example and offers
 * none for archiving. An example holds the word exactly, as Pick the word and Fill the gap need.
 */
export const AI_REQUEST =
  "Add 50 common words that aren't in this file yet. Give each new row an empty id and one short " +
  'example sentence that holds the word exactly as written, with the same letters and case (not as ' +
  "the sentence's first word). Keep the header row and every row as they are, with their ids. Put " +
  'quotes around any cell with a comma. Send it back as a CSV file I can download.';

const COPY_FAILED = "Couldn't copy. Select the text instead.";
const AI_STEPS_ID = 'more-words-ai';
/** When added words arrive: after Add with AI's import, and after Next 50 common words. */
const ADDED_WORDS_JOIN =
  "Added words join tomorrow's new words, or Keep going's Learn more once a day with rounds is done.";
/** Next 50 common words' status when every word it offered was stored meanwhile (another tab). */
const HAD_ALL = 'You have these words already.';

/** One way to add words: a button read as "name, tag, line" (the tag, a pill, only when given). */
function Way(props: {
  name: string;
  line: string;
  onClick: () => void;
  tag?: string;
  disabled?: boolean;
  expanded?: boolean;
  controls?: string;
}) {
  return (
    <button
      type="button"
      class="more-words__way"
      disabled={props.disabled}
      aria-expanded={props.expanded}
      aria-controls={props.controls}
      onClick={props.onClick}
    >
      <span class="more-words__way-text">
        <span class="more-words__way-head">
          <span class="more-words__way-name">{props.name}</span>
          <span class="visually-hidden">, </span>
          {props.tag && (
            <>
              <span class="more-words__tag">{props.tag}</span>
              <span class="visually-hidden">, </span>
            </>
          )}
        </span>
        <span class="more-words__way-line">{props.line}</span>
      </span>
      <span class="more-words__chevron" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

/** Add with AI's three steps: copy the request, share each open deck, import the file. */
function AiSteps(props: {
  decks: string[];
  copied: boolean;
  onCopy: () => void;
  onShare: (deck: string) => void;
  onImport: () => void;
}) {
  const deck = props.decks.length === 1 ? props.decks[0] : 'the deck you shared';
  return (
    <ol class="more-words__steps" id={AI_STEPS_ID}>
      <li>
        <p>Ask the chat this:</p>
        <p class="more-words__request">{AI_REQUEST}</p>
        <button type="button" class="btn btn--block" onClick={props.onCopy}>
          Copy the request
        </button>
        <p class="muted" role="status">
          {props.copied ? 'Copied' : ''}
        </p>
      </li>
      <li>
        <p>Share your words with the chat:</p>
        {props.decks.map((name) => (
          <button
            key={name}
            type="button"
            class="btn btn--ghost btn--block"
            onClick={() => props.onShare(name)}
          >
            {`Share ${name} as CSV`}
          </button>
        ))}
        <p class="muted">The CSV holds words only; pictures stay on this phone.</p>
      </li>
      <li>
        <p>Bring the chat&apos;s file back:</p>
        <button type="button" class="btn btn--ghost btn--block" onClick={props.onImport}>
          Import the file
        </button>
        <p class="muted">
          {'Save the file the chat sends, tap Import the file and choose it. At Add to a deck, ' +
            `choose ${deck}: your words keep their progress and none is offered for archiving.`}
        </p>
        <p class="muted">
          {"If the chat can't send a file, ask it for just the new words, one per line like " +
            '“кот – cat” (no examples), and paste them at Import or paste a list, choosing ' +
            `${deck} in its Deck field.`}
        </p>
        <p class="muted">{ADDED_WORDS_JOIN}</p>
      </li>
    </ol>
  );
}

/** The Add words screen for a given state; `MoreWordsScreen` holds the state and actions. */
export function MoreWordsView(props: {
  /** The line of the notice it was opened from: the decks run low, or which are out (outLine). */
  line: string;
  /** What Next 50 common words added; it takes the line's place. */
  status?: string;
  /** Next 50 common words: how many it adds and into which deck; undefined hides its row. */
  common?: { count: number; deck: string; busy: boolean };
  /** The section, for moving focus to the title after an add. */
  focusRoot?: Ref<HTMLElement>;
  /** The open decks with words, each with its Share button. */
  decks: string[];
  /** Words Back to front would add a card for; 0 hides its row. */
  backToFront: number;
  aiOpen: boolean;
  copied?: boolean;
  /** A failed copy, share or add. */
  error?: string;
  onBack: () => void;
  onDecks: () => void;
  onImport: () => void;
  onToggleAi: () => void;
  onCopy: () => void;
  onShare: (deck: string) => void;
  onCommon?: () => void;
}) {
  const { backToFront, aiOpen, common } = props;
  return (
    <section class="more-words" aria-labelledby="more-words-title" ref={props.focusRoot}>
      <button type="button" class="btn btn--ghost btn--block" onClick={props.onBack}>
        <Icon name="arrow-left" />
        Back
      </button>
      <h2 id="more-words-title" class="screen-title" data-focus="screen" tabIndex={-1}>
        Add words
      </h2>
      {/* One flex item, so the status paragraph, empty until an add, adds no gap. */}
      <div>
        {!props.status && <p class="muted">{`${props.line} Your reviews carry on either way.`}</p>}
        <p class="muted" role="status">
          {props.status ?? ''}
        </p>
      </div>
      {props.error && (
        <p class="inline-alert" role="alert">
          {props.error}
        </p>
      )}
      <div class="card more-words__ways">
        {common && (
          <Way
            name={`Next ${plural(common.count, 'common word')}`}
            tag="Best next step"
            line={`The most-used Russian words you don't have yet, from a list built into the app. They go into ${common.deck}.`}
            disabled={common.busy}
            onClick={props.onCommon ?? (() => {})}
          />
        )}
        {backToFront > 0 && (
          <Way
            name="Back to front"
            line={`Ask your ${plural(backToFront, 'word')} the other way round: see the meaning, give the word.`}
            onClick={props.onDecks}
          />
        )}
        <Way
          name="Import or paste a list"
          line="A file, or lines like “кот – cat”."
          onClick={props.onImport}
        />
        <Way
          name="Starter decks"
          line="Ready-made decks to begin a new topic."
          onClick={props.onImport}
        />
        <Way
          name="Add with AI"
          line="Share the deck as CSV, ask an AI chat for more words and examples, then import its reply."
          expanded={aiOpen}
          controls={aiOpen ? AI_STEPS_ID : undefined}
          onClick={props.onToggleAi}
        />
        {aiOpen && (
          <AiSteps
            decks={props.decks}
            copied={props.copied === true}
            onCopy={props.onCopy}
            onShare={props.onShare}
            onImport={props.onImport}
          />
        )}
      </div>
      <p class="muted">
        New words still come 5 at a time, inside your daily goal. Add nothing and your days are just
        reviews: the streak still counts.
      </p>
    </section>
  );
}

/**
 * Add words, from Today's notice when the open decks run low or out: Next 50 common words (added
 * here, into the user's Russian deck), Back to front (the Decks screen), the Import screen (a file,
 * a pasted list, starter decks) and Add with AI (copy a request, share a deck as CSV, import the
 * reply).
 */
export function MoreWordsScreen(props: {
  cards: StoredCard[];
  /** The notice's line it was opened from; default: which open decks have no new words left. */
  line?: string;
  paused: string[];
  reverseDecks: string[];
  /** Back: Today, which reloads as it shows. */
  onBack: () => void;
  /** Back after an add: Today cleared first, so its old notice isn't shown while it reloads. */
  onDone?: () => void;
  /** After an add: Today reloads its cards in place, so Back to front, Share and Decks hold them. */
  onAdded?: () => void;
  onDecks: () => void;
  onImport: () => void;
}) {
  const { cards, paused } = props;
  const [aiOpen, setAiOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  // The add's outcome, in the top line's place. The row then goes for this visit: one batch a visit.
  const [status, setStatus] = useState<string>();
  const root = useRef<HTMLElement>(null);
  // Set on the tap itself: a double tap lands before the disabled row renders.
  const writing = useRef(false);
  // After an add the row is gone: focus goes to the title, so VoiceOver reads on into the status.
  useFocusOnChange(root, status ? 'added' : 'open', '[data-focus="screen"]');
  const decks = openDecks(cards, paused);
  const commonDeck = commonWordsDeck(cards, paused);
  const commonRows = commonDeck && !status ? nextCommonWords(cards) : [];
  // Each tap starts afresh, so an old "Copied" or alert never stands beside a new result.
  const clear = () => {
    setCopied(false);
    setError(undefined);
  };
  // Straight from the tap, with nothing awaited first: iOS only shares while the tap's permission lasts.
  const share = (deck: string) => {
    clear();
    void shareFile(deckCsv(cards, deck), DECK_SHARE_WORDS).then((outcome) => {
      if (outcome.status === 'error') setError(outcome.message);
    });
  };
  // A browser without the clipboard throws before any promise; both failures leave the text to select.
  const copy = () => {
    clear();
    try {
      void navigator.clipboard.writeText(AI_REQUEST).then(
        () => setCopied(true),
        () => setError(COPY_FAILED),
      );
    } catch {
      setError(COPY_FAILED);
    }
  };
  const addCommon = async (deck: string) => {
    if (writing.current) return;
    writing.current = true;
    clear();
    setBusy(true);
    try {
      const rows = commonRows.map(([front, back], i) => ({ front, back, tags: [], line: i + 1 }));
      const { added } = await addDeckCards(await getDb(), rows, Date.now(), deck);
      setStatus(
        added > 0 ? `Added ${plural(added, 'word')} to ${deck}. ${ADDED_WORDS_JOIN}` : HAD_ALL,
      );
      props.onAdded?.();
    } catch (failure) {
      setError(describeError('add the words', failure));
    }
    writing.current = false;
    setBusy(false);
  };
  return (
    <MoreWordsView
      line={props.line ?? outLine(decks)}
      status={status}
      common={
        commonDeck && commonRows.length > 0
          ? { count: commonRows.length, deck: commonDeck, busy }
          : undefined
      }
      focusRoot={root}
      onCommon={() => commonDeck && void addCommon(commonDeck)}
      decks={decks}
      backToFront={backToFrontWords(cards, paused, props.reverseDecks)}
      aiOpen={aiOpen}
      copied={copied}
      error={error}
      onBack={status ? (props.onDone ?? props.onBack) : props.onBack}
      onDecks={props.onDecks}
      onImport={props.onImport}
      onToggleAi={() => setAiOpen((open) => !open)}
      onCopy={copy}
      onShare={share}
    />
  );
}
