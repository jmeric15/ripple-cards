import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { Icon } from '../design/Icon';
import type { StoredCard } from '../storage/db';
import { elements, voiced } from '../today/fixtures';
import { WordListView } from './WordList';

// Acceptance, 18.4 plan v3 Step 4 (Word list picture mark); lands with Step 4. Sources, cited as:
// - request.md:18 "add, show and back up a picture per card"; request.md:62-64 approved the
//   milestone plan.
// - milestone:N = .git/ripple-m17-20-plan.md line N: 299-301 "Your words shows a small picture mark
//   on words that have one, not the picture: the list renders every row …, and 3,000 thumbnails after
//   an Anki import would load ~120 MB"; 302 which words have one comes from the stored keys.
// - plan:Step 4 gives the prop: WordListView `pictured?: ReadonlySet<string>` (keys of words with a
//   picture).
// - gate1:N = request.md line N, "## Gate 1 (2026-12-26)": every Unsettled item took the plan's
//   behaviour (the items as acceptance/index.md listed them); 103-104 "U4 8rem cap in rounds, centred
//   in flip cards"; 104-105 "U6 Word list mark: icon inside .word-row__front with hidden ", has a
//   picture"" (index.md's U6: a hand-drawn `image` icon after the word); 105 "U7 archived rows no
//   mark". The frame's CSS tests (U4) stayed with 18.4a in src/today/picture-frame.acceptance.test.ts.
// Keys read on open and after a Save run in effects (U11): checks.md C5.
const noop = () => {};
const word = (front: string, back: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back, tags: [], archived: false, createdAt: 1 },
});
const KOSHKA = word('кошка', 'cat');
const SOBAKA = word('собака', 'dog');
const list = (pictured: ReadonlySet<string>) =>
  renderToString(
    <WordListView
      {...{ cards: [KOSHKA, SOBAKA], day: undefined, now: 0, query: '', onQuery: noop }}
      {...{ onEdit: noop, onUndo: noop, onUnarchive: noop, onBack: noop, onDecks: noop }}
      pictured={pictured}
    />,
  );
const rowOf = (markup: string, key: string) => {
  const rows = elements(markup, 'word-row').filter((row) => row.includes(`data-key="${key}"`));
  if (rows.length !== 1) throw new Error(`expected one row for ${key}, found ${rows.length}`);
  return rows[0];
};
const marks = (row: string) => row.match(/<svg\b/g) ?? [];

describe('the Word list marks words that have a picture (milestone:299-301)', () => {
  it('a word with a picture shows a small mark in its row; a word without one shows none', () => {
    const page = list(new Set([KOSHKA.key]));
    expect(marks(rowOf(page, KOSHKA.key))).toHaveLength(1);
    expect(marks(rowOf(page, SOBAKA.key))).toHaveLength(0);
  });

  it('shows the mark, not the picture: no thumbnail in the list', () => {
    const page = list(new Set([KOSHKA.key, SOBAKA.key]));
    expect(marks(rowOf(page, KOSHKA.key))).toHaveLength(1);
    expect(marks(rowOf(page, SOBAKA.key))).toHaveLength(1);
    expect(page).not.toMatch(/<img\b/);
  });
});

// gate1:104-105 U6: the mark is the `image` icon after the word, inside `.word-row__front`, and
// VoiceOver hears ", has a picture" after the word.
describe('the mark, seen and heard (gate1:104-105)', () => {
  const frontOf = (markup: string, key: string) => {
    const [front] = elements(rowOf(markup, key), 'word-row__front');
    if (!front) throw new Error(`no .word-row__front for ${key}`);
    return front;
  };
  const imageIcon = renderToString(<Icon name="image" />);

  it('the image icon is drawn', () => {
    expect(imageIcon).toMatch(/<path\b[^>]*\bd="M/);
  });

  it('a pictured word: the image icon after the word and ", has a picture" spoken; else just the word', () => {
    const page = list(new Set([KOSHKA.key]));
    const front = frontOf(page, KOSHKA.key);
    expect(front).toContain(imageIcon);
    expect(front.indexOf(imageIcon)).toBeGreaterThan(front.indexOf('кошка'));
    expect(front).toMatch(/class="visually-hidden"[^>]*>, has a picture</);
    expect(voiced(front)).toBe('кошка, has a picture');
    expect(frontOf(page, SOBAKA.key)).not.toMatch(/<svg\b/);
    expect(voiced(frontOf(page, SOBAKA.key))).toBe('собака');
  });
});

// gate1:105 U7: archived words show no mark, even with a picture.
describe('archived words (gate1:105 "archived rows no mark")', () => {
  it('an archived word with a picture shows no mark, while an active one does', () => {
    const archived: StoredCard = { ...word('дом', 'house'), archived: true };
    const page = renderToString(
      <WordListView
        {...{ cards: [KOSHKA, archived], day: undefined, now: 0, query: '', onQuery: noop }}
        {...{ onEdit: noop, onUndo: noop, onUnarchive: noop, onBack: noop, onDecks: noop }}
        pictured={new Set([KOSHKA.key, archived.key])}
      />,
    );
    const archivedRows = elements(page, 'word-row--archived');
    expect(archivedRows).toHaveLength(1);
    expect(archivedRows[0]).toContain('дом');
    expect(archivedRows[0]).not.toMatch(/<svg\b/);
    expect(archivedRows[0]).not.toMatch(/picture/i);
    expect(marks(rowOf(page, KOSHKA.key))).toHaveLength(1);
  });
});
