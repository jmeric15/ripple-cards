import { describe, expect, it } from 'vitest';
import { parseCards } from './parseCards';

// Acceptance, 19.2 plan v3 Step 1.1 (one stripHtml for Anki's text export and .apkg fields),
// through the Anki text export (`#html:true`). milestone:N = .git/ripple-m17-20-plan.md line N;
// plan:N = the part plan v3. milestone:353-356 "as plain text (HTML removed, named and numeric
// entities decoded, so a stress mark written `&#769;` becomes the combining accent; `<br>` as a
// line break". Gate 1.N = request.md's Gate 1 item N (request.md:101-125).
const ACCENT = '\u0301';
const frontOf = (html: string) =>
  parseCards(`#separator:tab\n#html:true\n${html}\tback\n`, 'deck.txt').cards[0]?.front;

describe('Anki HTML becomes plain text (plan Step 1.1)', () => {
  it.each([
    // milestone:354-355, decimal and hex
    ['a decimal stress mark', 'приве&#769;т', `приве${ACCENT}т`],
    ['a hex stress mark', 'приве&#x301;т', `приве${ACCENT}т`],
    // milestone:355; Anki writes <br>, <br/> and <br />
    ['<br> in each spelling', 'one<br>two<br/>three<br class="x" />four', 'one\ntwo\nthree\nfour'],
    // milestone:354 "named … entities decoded" past the six: Gate 1.1 (request.md:101-102) the
    // short list (apos, ndash, mdash, hellip, laquo, raquo, shy), other names left as written
    ['Russian quotes and a dash', '&laquo;кот&raquo; &mdash; cat', '«кот» — cat'],
    ['the rest of the short list', 'it&apos;s&ndash;ко&shy;т&hellip;', "it's–кот…"],
    ['a named entity off the short list as written', 'caf&eacute;', 'caf&eacute;'],
    // Gate 1.7 (request.md:111-113): containers such as ul and table aren't on the list
    ['containers, with no line break', 'a<ul>b<table>c<span>d', 'abcd'],
    // milestone:353 HTML removed: a comment or a style block is markup, not text (plan:37)
    ['a comment and a style block', 'a<!-- hidden -->b<style>.x{color:red}</style>c', 'abc'],
  ])('reads %s', (_, html, text) => {
    expect(frontOf(html)).toBe(text);
  });

  // Gate 1.7 (request.md:111-113) the plan's list (plan:38-42), opening tags with or without
  // attributes
  it('starts a line at each opening tag on the line-break list', () => {
    const tags = ['p', 'li', 'dd', 'dt', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote'];
    tags.push('pre', 'hr', 'section', 'article', 'header', 'footer', 'figure', 'figcaption');
    const html = tags.map((tag, i) => (i % 2 ? `<${tag} class="x">${tag}` : `<${tag}>${tag}`));
    expect(frontOf(`start${html.join('')}`)).toBe(['start', ...tags].join('\n'));
  });

  // plan:44-46 numbers outside 1–0x10FFFF or in the surrogates are left as written;
  // parseCards.ts:81 "Never throws"
  it('leaves numeric entities that name no character as written, without throwing', () => {
    expect(frontOf('&#9999999; &#xD800; &#0; x')).toBe('&#9999999; &#xD800; &#0; x');
  });

  // plan:46 one pass: a typed "&#769;" is stored as "&amp;#769;" and must read back as typed
  it('decodes in one pass, so &amp;#769; reads as the text &#769;', () => {
    expect(frontOf('&amp;#769;')).toBe('&#769;');
  });
});
