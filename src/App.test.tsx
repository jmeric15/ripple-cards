import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App } from './App';

const headingText = (html: string): string | undefined =>
  /<h1[^>]*>([\s\S]*?)<\/h1>/
    .exec(html)?.[1]
    .replace(/<[^>]+>/g, '')
    .trim();

describe('placeholder page', () => {
  // request.md:60 "a placeholder page"; request.md:50-53 the approved plan (project-plan.md,
  // titled "Ripple: ...") names the app Ripple.
  it('renders a top-level heading naming the app Ripple', () => {
    expect(headingText(renderToString(<App />))).toContain('Ripple');
  });
});
