import type { ComponentChildren } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { decls, parse, splitReducedMotion } from '../design/testReading';
import { stylesheets } from './fixtures';
import { InstallCoach } from './InstallCoach';
import {
  buttons,
  byClass,
  classes,
  elements,
  iconOf,
  spoken,
  text,
  type ElementNode,
} from './testVnodes';

// Acceptance, 17.4 plan v3 Step 3 (the InstallCoach card), with Step 2's Share glyph seen through
// the card and Step 5's motion/colour guards; lands with Steps 2, 3 and 5. The component, its props
// and the class name are plan Step 3's. Every expected word or behaviour is from the outline settled
// by request.md:62 (plan gate → milestone plan 17.4), .git/ripple-m17-20-plan.md:211-222, cited as
// outline:N; request.md:41-42 "designed dark mode and Reduce Motion". Copy the outline gives only by
// meaning is matched loosely; exact copy the part plan chose is not asserted (index.md, Unsettled).

const TITLE = 'Add Ripple to your Home Screen'; // outline:212, quoted

const render = (hasWords: boolean) => {
  const onBackup = vi.fn();
  const onNotNow = vi.fn();
  const root = <InstallCoach hasWords={hasWords} onBackup={onBackup} onNotNow={onNotNow} />;
  const [card, ...extra] = byClass(root, 'install-coach');
  return { root, card, extra, onBackup, onNotNow };
};
const flat = (node: ComponentChildren) => text(node).replace(/\s+/g, ' ');
const named = (root: ComponentChildren, name: string) =>
  buttons(root).filter((b) => text(b).trim() === name);
const inner = (el: ElementNode) => elements(el.props.children);
const stepsList = (card: ElementNode) =>
  inner(card).find((el) => el.type === 'ol' || el.type === 'ul');
const items = (list: ElementNode) => inner(list).filter((el) => el.type === 'li');
const shareStep = (card: ElementNode) =>
  items(stepsList(card)!).find((li) => /\bShare\b/.test(flat(li)));

describe.each([
  ['with words', true],
  ['with no words', false],
])('the card, %s (plan Step 3)', (_, hasWords) => {
  it('is one .install-coach element', () => {
    const { card, extra } = render(hasWords);
    expect(card, '.install-coach').toBeDefined();
    expect(extra).toEqual([]);
  });

  // outline:212 the title, quoted; outline:222 VoiceOver reads the title first
  it(`its heading is "${TITLE}"`, () => {
    const { card } = render(hasWords);
    const heading = inner(card).find((el) => /^h[1-6]$/.test(String(el.type)));
    expect(heading, 'a heading').toBeDefined();
    expect(flat(heading).trim()).toBe(TITLE);
  });

  // outline:213 "why (works offline, full screen, and Safari's clean-up of unused sites' data
  // doesn't touch it)"
  it.each<[string, RegExp]>([
    ['works offline', /offline/i],
    ['full screen', /full[ -]screen/i],
    ["Safari's clean-up doesn't touch it", /Safari.{0,40}clean-?up|clean-?up.{0,60}Safari/i],
  ])('says why: %s', (_, pattern) => {
    expect(flat(render(hasWords).card)).toMatch(pattern);
  });

  // outline:214-216 "Tap Share (on iOS 26 and later it may be under •••), then Add to Home Screen,
  // then Add" (keep Open as Web App on where shown); outline:222 "steps as a list"
  it('the steps are a list: Share, then Add to Home Screen, then Add', () => {
    const list = stepsList(render(hasWords).card);
    expect(list, 'an ol or ul').toBeDefined();
    expect(items(list!).length).toBeGreaterThan(0);
    const steps = flat(list);
    const share = steps.search(/\bShare\b/);
    const addToHome = steps.search(/Add to Home Screen/);
    const add = [...steps.matchAll(/\bAdd\b(?! to Home Screen)/g)].find(
      (m) => (m.index ?? -1) > addToHome,
    );
    expect(share, 'Share').toBeGreaterThanOrEqual(0);
    expect(addToHome, 'Add to Home Screen after Share').toBeGreaterThan(share);
    expect(add, 'Add after Add to Home Screen').toBeDefined();
  });

  it('the steps say that on iOS 26 and later Share may be under ••• (More)', () => {
    const steps = flat(stepsList(render(hasWords).card));
    expect(steps).toMatch(/iOS 26/);
    expect(steps).toMatch(/•••|⋯|…|\bMore\b/);
  });

  it('the steps say to keep Open as Web App on', () => {
    const steps = flat(stepsList(render(hasWords).card));
    expect(steps).toMatch(/Open as Web App/);
    expect(steps).toMatch(/Open as Web App\W{0,3}\s*on|on[^.]{0,20}Open as Web App/i);
  });

  // outline:216 "with the Share glyph drawn inline" (plan Step 2: Icon `share`); decorative, so the
  // word Share is what VoiceOver reads
  it('the Share step draws the Share glyph inline, hidden from VoiceOver, and says "Share"', () => {
    const list = stepsList(render(hasWords).card)!;
    const step = items(list).find((li) => /\bShare\b/.test(flat(li)));
    expect(step, 'a step naming Share').toBeDefined();
    const svg = inner(step!).find((el) => el.type === 'svg');
    expect(svg, 'an inline svg in the Share step').toBeDefined();
    expect(svg!.props['aria-hidden']).toBe('true');
    const path = inner(svg!).find((el) => el.type === 'path');
    expect(String(path?.props.d ?? ''), 'a drawn path').toMatch(/^M[\d.]/);
    expect(iconOf(step!.props.children)).toBe('share');
    expect(spoken(step)).toMatch(/\bShare\b/);
  });

  // outline:222 "VoiceOver order (title, why, steps as a list, buttons)"
  it('reads in order: title, why, steps, then the buttons', () => {
    const { card } = render(hasWords);
    const all = flat(card);
    const list = stepsList(card)!;
    const title = all.indexOf(TITLE);
    const why = all.search(/offline/i);
    const steps = all.indexOf(flat(list));
    expect(title, 'title').toBe(all.search(/\S/));
    expect(why, 'why after the title').toBeGreaterThan(title);
    expect(steps, 'steps after why').toBeGreaterThan(why);
    const order = inner(card);
    const cardButtons = order.filter((el) => el.type === 'button');
    expect(cardButtons.length).toBeGreaterThan(0);
    for (const b of cardButtons) expect(order.indexOf(b)).toBeGreaterThan(order.indexOf(list));
    expect(buttons(list.props.children)).toEqual([]);
  });

  // outline:221 "Not now" on every card
  it('Not now: one button, calls onNotNow only', () => {
    const { card, onBackup, onNotNow } = render(hasWords);
    const notNow = named(card, 'Not now');
    expect(notNow).toHaveLength(1);
    notNow[0].props.onClick?.();
    expect(onNotNow).toHaveBeenCalledTimes(1);
    expect(onBackup).not.toHaveBeenCalled();
  });

  // outline:222 "Reduce Motion (no slide)"
  it('carries no motion or slide class', () => {
    const markup = renderToString(render(hasWords).root);
    const classAttrs = [...markup.matchAll(/class="([^"]*)"/g)].map((m) => m[1]).join(' ');
    expect(classAttrs).not.toMatch(/\bmotion-|slide|anim/);
  });
});

// Gate 1 for 17.4 (request.md:96-113) accepted plan v3's copy and markup; each sentence below is
// matched by its gist, cited as gate:N (the answer's number).
describe.each([
  ['with words', true],
  ['with no words', false],
])('the card, %s: Gate 1 copy and markup (plan Step 3)', (_, hasWords) => {
  // gate:1 the why sentence: full screen, offline and Safari's clean-up in one sentence
  it("says why in one paragraph: full screen, offline, Safari's clean-up", () => {
    const why = inner(render(hasWords).card)
      .filter((el) => el.type === 'p')
      .map(flat);
    const gist = [/full[ -]screen/i, /offline/i, /Safari.{0,40}clean-?up/i];
    expect(why.find((p) => gist.every((g) => g.test(p)))).toBeDefined();
  });

  // gate:1 the Edit Actions hint in the Add to Home Screen step
  it('the Add to Home Screen step says to tap Edit Actions if it is not listed', () => {
    const steps = items(stepsList(render(hasWords).card)!).map(flat);
    expect(steps.find((s) => /Add to Home Screen.*Edit Actions/.test(s))).toBeDefined();
  });

  // gate:1 "Tap Add, then open Ripple from your Home Screen."
  it('the last step says to open Ripple from your Home Screen', () => {
    const steps = items(stepsList(render(hasWords).card)!).map(flat);
    expect(steps.at(-1)).toMatch(/open Ripple from your Home Screen/i);
  });

  // gate:2 the in-app browser hint, under the steps
  it('says to open this page in Safari if Share or Add to Home Screen is missing', () => {
    const { card } = render(hasWords);
    const all = flat(card);
    const hint = all.search(/Can.t find Share[^.?]*\?\s*Open this page in Safari/i);
    expect(hint, 'the hint').toBeGreaterThan(all.indexOf(flat(stepsList(card))));
  });

  // gate:3 ⋯ hidden from VoiceOver, with a visually hidden "More" beside it
  it('the ⋯ is aria-hidden, with a visually hidden "More" beside it', () => {
    const step = shareStep(render(hasWords).card)!;
    expect(flat(step)).toContain('⋯');
    expect(spoken(step)).not.toContain('⋯');
    const more = inner(step).filter((el) => classes(el).includes('visually-hidden'));
    expect(more.map(flat).join(' ')).toMatch(/\bMore\b/);
  });

  // Review r1: iOS 27 names Safari's ⋯ button Page Menu, so VoiceOver hears both names.
  it('the hidden name for ⋯ also says Page Menu (iOS 27)', () => {
    const step = shareStep(render(hasWords).card)!;
    expect(spoken(step)).toMatch(/More or Page Menu/);
  });

  // gate:4 a section labelled by its h2
  it('is a section labelled by its h2', () => {
    const { card } = render(hasWords);
    const h2 = inner(card).find((el) => el.type === 'h2');
    expect(card.type).toBe('section');
    expect(h2?.props.id, 'the h2 has an id').toBeTruthy();
    expect(card.props['aria-labelledby']).toBe(h2?.props.id);
  });

  // gate:4 an ordered list
  it('the steps are an ordered list', () => {
    expect(stepsList(render(hasWords).card)?.type).toBe('ol');
  });
});

describe('with words on this phone (plan Step 3)', () => {
  // outline:218-219 "The Home Screen app starts empty: its storage is separate. With words in this
  // tab the card says so and offers "Save a backup" first (restore it in the Home Screen app)"
  it('says the Home Screen app starts empty (its storage is separate)', () => {
    expect(flat(render(true).card)).toMatch(/\bempty\b|\bseparate\b/i);
  });

  it('says to restore the backup in the Home Screen app', () => {
    expect(flat(render(true).card)).toMatch(/\brestore\b/i);
  });

  it('offers Save a backup, which calls onBackup only', () => {
    const { card, onBackup, onNotNow } = render(true);
    const save = named(card, 'Save a backup');
    expect(save).toHaveLength(1);
    save[0].props.onClick?.();
    expect(onBackup).toHaveBeenCalledTimes(1);
    expect(onNotNow).not.toHaveBeenCalled();
  });

  it('has exactly two buttons: Save a backup and Not now', () => {
    const names = buttons(render(true).card).map((b) => text(b).trim());
    expect([...names].sort()).toEqual(['Not now', 'Save a backup']);
  });

  // gate:1 the empty-app line names Restore a backup (reached past the welcome)
  it('says to go past the welcome and tap Restore a backup in the Home Screen app', () => {
    expect(flat(render(true).card)).toMatch(/welcome.{0,40}Restore a backup/i);
  });

  // gate:4 Save a backup before Not now
  it('Save a backup comes before Not now', () => {
    const names = buttons(render(true).card).map((b) => text(b).trim());
    expect(names).toEqual(['Save a backup', 'Not now']);
  });

  // gate:4 the empty-app line before the steps
  it('the empty-app line comes before the steps', () => {
    const { card } = render(true);
    const all = flat(card);
    const line = all.search(/\bempty\b/i);
    expect(line, 'the empty-app line').toBeGreaterThanOrEqual(0);
    expect(line).toBeLessThan(all.indexOf(flat(stepsList(card))));
  });
});

describe('with no words (plan Step 3)', () => {
  // outline:219-220 "with none it just shows the steps"
  it('no Save a backup, and no backup or restore line', () => {
    const { card } = render(false);
    expect(named(card, 'Save a backup')).toEqual([]);
    expect(flat(card)).not.toMatch(/backup|restore/i);
  });

  it('its only button is Not now', () => {
    expect(buttons(render(false).card).map((b) => text(b).trim())).toEqual(['Not now']);
  });
});

// Guards (pass before Step 5 too): request.md:41-42 "designed dark mode and Reduce Motion";
// outline:222 "Dark mode ... Reduce Motion (no slide)". The card's styles take colours from the
// theme tokens (which switch in dark mode) and add no animation.
describe('.install-coach styles (plan Step 5 guards)', () => {
  const { outside } = splitReducedMotion(stylesheets());
  const coachDecls = decls(parse(outside), (sel) => sel.includes('.install-coach'));

  it('add no animation or transition', () => {
    expect(coachDecls.filter(([p]) => /^(animation|transition)/.test(p))).toEqual([]);
  });

  it('use no literal colours (hex, rgb, hsl)', () => {
    const literal = coachDecls.filter(([, v]) => /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?)\(/i.test(v));
    expect(literal).toEqual([]);
  });
});
