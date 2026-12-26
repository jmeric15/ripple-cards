import { describe, expect, it } from 'vitest';

// Acceptance, 18.3 plan v2 Step 5 (Docs); lands with Step 5. Sources, cited as:
// - request.md:79 "Picture size": **512 px**; request.md:62-64 approved the milestone plan.
// - milestone:N = .git/ripple-m17-20-plan.md line N: 284-286 "Add a picture" (Photo Library, Take
//   Photo or Files), "a preview, Replace and Remove; saved with the card's Save", "longest side 512
//   px"; 287 "orientation from the photo"; 289-290 "the phone check covers HEIC (A8)"; 291 "Paste,
//   file import and Share a deck carry no pictures"; 311 "M18 iPhone checks: add from Photos and
//   from the camera (HEIC photo), picture sizes"; 230 "about 30–50 KB each".
// - request.md:103 (Gate 1 answer 1): Add with AI's Share buttons say so too; plan.md:163-165 (v3)
//   puts it in README's Add with AI paragraph.
// Loose on wording, as src/readme-restore-pictures.acceptance.test.ts is.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const paragraphs = read('../README.md')
  .split(/\n\s*\n/)
  .map(flat);
const paragraphWith = (words: string) => paragraphs.find((p) => p.includes(words)) ?? '';
const sentences = paragraphs.flatMap((p) => p.split(/(?<=[.!?])\s+/));
/** The checklist's Milestone 18 items, each on one line. */
const m18 = read('../docs/iphone-checklist.md')
  .split(/\n(?=\s*- \[ \])/)
  .map(flat)
  .filter((item) => item.includes('Milestone 18'));
const anyItem = (pattern: RegExp) => m18.some((item) => pattern.test(item));

describe('README: the card form’s picture', () => {
  it('says where Add a picture takes it from, how small it is made, and that Save keeps it', () => {
    const picture = paragraphWith('Add a picture');
    expect(picture).not.toBe('');
    for (const words of ['Photo Library', 'Take Photo', '512', 'Replace', 'Remove', 'Save'])
      expect(picture, words).toContain(words);
    expect(picture).toMatch(/Files|Choose File/);
  });

  it('says Share as CSV holds no pictures', () => {
    expect(paragraphWith('**Share as CSV**')).toMatch(/picture/i);
  });

  it('says Add with AI’s shared CSV holds words only', () => {
    const ai = paragraphWith('**Add with AI**');
    expect(ai).toMatch(/picture/i);
    expect(ai).toMatch(/words only|no pictures|without (its |the )?pictures|pictures stay/i);
  });

  it('says import and paste bring no pictures', () => {
    expect(sentences.some((s) => /import|paste/i.test(s) && /picture/i.test(s))).toBe(true);
  });
});

describe('iPhone checklist: the Milestone 18 picture checks', () => {
  it('adds from Photo Library and from Take Photo (a HEIC photo)', () => {
    expect(anyItem(/Photo Library|Photos/)).toBe(true);
    expect(anyItem(/Take Photo|camera/i) && anyItem(/HEIC/)).toBe(true);
  });

  it('checks a portrait photo comes out upright', () => {
    expect(anyItem(/upright/i)).toBe(true);
  });

  it('checks picture sizes, about 30–50 KB each', () => {
    expect(anyItem(/\b(30|40|50)\s?KB/)).toBe(true);
  });
});
