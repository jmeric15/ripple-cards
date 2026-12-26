import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { BackupView } from '../backup/BackupScreen';
import fixture from '../backup/fixtures/v1-backup.json';
import type { Backup } from '../backup/format';
import { countsOf } from '../backup/RestoreSection';
import { contrast } from './contrast';
import { palette } from './tokens';
import { tokensToCss } from './tokensToCss';

// Acceptance, plan step 3 (danger button). request.md:100 "buttons incl. danger"; request.md:82
// keeps contrast and VoiceOver labels; request.md:81 "Dark mode is designed, not inverted".

type Theme = keyof typeof palette;
// WCAG 2.2 SC 1.4.3 large text (>= 18.66px bold; .btn labels are 20px/800, elevation-css.test.ts).
const LARGE_TEXT_MINIMUM = 3;

// A plain record, so this compiles before the new key exists.
const colour = (theme: Theme, key: string): string => {
  const value = (palette[theme] as Record<string, string>)[key];
  if (value === undefined) throw new Error(`palette.${theme} has no "${key}"`);
  return value;
};

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const baseCss = readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const last = (selector: string, property: string) =>
  [...baseCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, sel]) => sel.split(',').some((s) => s.trim() === selector))
    .flatMap(([, , body]) => [...body.matchAll(/(?:^|;|\s)([\w-]+)\s*:\s*([^;]+)/g)])
    .filter(([, p]) => p === property)
    .map(([, , v]) => v.trim())
    .at(-1);

describe('danger button colours (request.md:82 contrast, both themes per request.md:81)', () => {
  it.each(['light', 'dark'] as const)(
    '%s: the label meets large-text contrast on the face',
    (t) => {
      expect(contrast(colour(t, 'onDanger'), colour(t, 'danger'))).toBeGreaterThanOrEqual(
        LARGE_TEXT_MINIMUM,
      );
    },
  );

  it('.btn--danger paints exactly that pair', () => {
    expect(last('.btn--danger', 'background')).toBe('var(--color-danger)');
    expect(last('.btn--danger', 'color')).toBe('var(--color-on-danger)');
  });

  it('emits --color-on-danger for the light root and the dark scheme', () => {
    const css = tokensToCss();
    const [light, dark] = css.split('@media (prefers-color-scheme: dark)');
    expect(light).toContain(`--color-on-danger: ${colour('light', 'onDanger')};`);
    expect(dark).toContain(`--color-on-danger: ${colour('dark', 'onDanger')};`);
  });
});

describe('restore confirm uses the danger button (request.md:100)', () => {
  const V1 = fixture as unknown as Backup;
  const html = renderToString(
    <BackupView
      {...{ save: undefined, lastBackupAt: undefined, saving: false, result: undefined }}
      {...{ onSave: () => {}, onDownload: () => {}, onBack: () => {} }}
      {...{ installed: true, snapshot: countsOf(V1), restore: { status: 'confirm', backup: V1 } }}
      {...{ onPickBackup: () => {}, onReplace: () => {}, onCancelRestore: () => {} }}
    />,
  );
  const buttonClass = (label: string) =>
    new RegExp(`<button\\b[^>]*\\bclass="([^"]*)"[^>]*>\\s*${label}\\s*</button>`).exec(html)?.[1];

  // request.md:82 VoiceOver labels unchanged: the label is still exactly "Replace everything".
  it('"Replace everything" is a .btn--danger with its label unchanged', () => {
    expect(buttonClass('Replace everything')?.split(/\s+/)).toEqual(
      expect.arrayContaining(['btn', 'btn--danger']),
    );
  });

  it('"Cancel" is not a danger button', () => {
    expect(buttonClass('Cancel')).toBeDefined();
    expect(buttonClass('Cancel')).not.toContain('btn--danger');
  });
});

describe('danger label margin (plan step 3)', () => {
  // Above the large-text minimum: both themes clear the 4.5:1 normal-text bar.
  it.each(['light', 'dark'] as const)('onDanger on danger is at least 4.5:1 in %s', (theme) => {
    expect(contrast(palette[theme].onDanger, palette[theme].danger)).toBeGreaterThanOrEqual(4.5);
  });
});
