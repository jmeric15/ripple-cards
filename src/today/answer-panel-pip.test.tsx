import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { AnswerPanel } from './AnswerPanel';
import { elements } from './fixtures';

// Acceptance for M2 PR 13 step 4 (plan.md:60-66): Pip reacts inside the answer panel.
// request.md:128 "a nod on a right answer, an encouraging look on a wrong one".
const render = (tone?: 'right' | 'wrong') =>
  renderToString(
    <AnswerPanel result={tone && { tone, status: 'Result line' }} onNext={() => {}} />,
  );
const head = (markup: string) => elements(markup, 'answer-panel__head')[0] ?? '';
const STATUS = /<p\b[^>]*role="status"[^>]*>[\s\S]*?<\/p>/;

describe('Pip in the answer panel', () => {
  // plan.md:63-65: proud + animate (nod) for right, encouraging + animate (tilt) for wrong.
  it.each([
    ['right', 'proud', 'pip--nod'],
    ['wrong', 'encouraging', 'pip--tilt'],
  ] as const)('%s: the head shows Pip %s, 64px, playing %s', (tone, pose, reaction) => {
    const markup = head(render(tone));
    const svg = /<svg\b[^>]*aria-label="Pip the brain[^"]*"[^>]*>/.exec(markup)?.[0] ?? '';
    expect(svg).toContain(`aria-label="Pip the brain, ${pose}"`);
    expect(svg).toMatch(/\swidth="64"/);
    expect(svg).toMatch(new RegExp(`\\sclass="[^"]*\\b${reaction}\\b`));
  });

  // plan.md:61-62, 64-65: an aria-hidden span holds Pip, then the role=status p, inside the head;
  // the status text stays as it is (Pip is outside the status).
  it.each(['right', 'wrong'] as const)('%s: aria-hidden Pip, then the status', (tone) => {
    const markup = head(render(tone));
    const span = /<span\b[^>]*aria-hidden="true"[^>]*>\s*<svg\b[^>]*Pip the brain/.exec(markup);
    const status = STATUS.exec(markup);
    expect(span).not.toBeNull();
    expect(status).not.toBeNull();
    expect(span!.index).toBeLessThan(status!.index);
    expect(status![0]).not.toContain('Pip the brain');
    expect(status![0].replace(/<[^>]*>/g, '').trim()).toBe('Result line');
  });

  // plan.md:66 "Before an answer the head holds only the empty status p (still always rendered)".
  it('before an answer: the head holds only the empty status, no Pip', () => {
    const markup = head(render());
    expect(markup).not.toBe('');
    expect(
      markup
        .replace(/^<div\b[^>]*>|<\/div>$/g, '')
        .replace(STATUS, '')
        .trim(),
    ).toBe('');
    expect(
      STATUS.exec(markup)![0]
        .replace(/<[^>]*>/g, '')
        .trim(),
    ).toBe('');
    expect(render()).not.toContain('Pip the brain');
  });
});
