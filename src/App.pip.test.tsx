import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App, SHOWCASE_SCREENS } from './App';

const html = renderToString(<App />);
const toggle = /<div[^>]*aria-label="Showcase screen"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '';
const toggleNames = [...toggle.matchAll(/<button\b[^>]*>\s*([^<]*?)\s*<\/button>/g)].map(
  ([, name]) => name,
);

// request.md:69 "The placeholder page becomes a small style showcase that shows all of these";
// request.md:67 Pip is one of "these".
describe('Pip on the showcase', () => {
  // request.md:69: Pip can be reached from the showcase toggle.
  it('has a Pip button in the showcase toggle', () => {
    expect(toggleNames).toContain('Pip');
  });

  // request.md:69 shows "all of these": the earlier screens stay; plan step 3: the toggle reads
  // SHOWCASE_SCREENS, so it offers exactly its screens.
  it('offers exactly the showcase screens, keeping Style and Progress', () => {
    expect(Object.keys(SHOWCASE_SCREENS)).toEqual(
      expect.arrayContaining(['Style', 'Progress', 'Pip']),
    );
    expect(toggleNames).toEqual(Object.keys(SHOWCASE_SCREENS));
  });

  // request.md:67 "in a few poses (happy, cheering, sleepy)": the Pip screen shows all three.
  it('the Pip screen shows Pip happy, cheering and sleepy', () => {
    const screen = renderToString(SHOWCASE_SCREENS.Pip());
    const labels = [...screen.matchAll(/<svg\b[^>]*>/g)]
      .filter(([tag]) => tag.includes('role="img"'))
      .map(([tag]) => /aria-label="([^"]*)"/.exec(tag)?.[1]);
    expect(labels.sort()).toEqual(
      ['Pip the otter, cheering', 'Pip the otter, happy', 'Pip the otter, sleepy'].sort(),
    );
  });

  // request.md:67 pose names; plan step 3: captions are aria-hidden so VoiceOver reads each pose
  // once, from Pip's own label.
  it.each(['Happy', 'Cheering', 'Sleepy'])(
    'captions a pose "%s", hidden from VoiceOver',
    (caption) => {
      const screen = renderToString(SHOWCASE_SCREENS.Pip());
      expect(screen).toMatch(
        new RegExp(`<\\w+\\b[^>]*aria-hidden="true"[^>]*>\\s*${caption}\\s*<`),
      );
    },
  );
});
