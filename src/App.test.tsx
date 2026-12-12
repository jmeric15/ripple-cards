import type { ComponentType } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import * as AppModule from './App';

// plan.md step 2 names the component `App` but not its export style; accept named or default.
const appExports = AppModule as unknown as Record<string, ComponentType | undefined>;
const App = appExports.App ?? appExports.default;

const headingText = (html: string): string | undefined =>
  /<h1[^>]*>([\s\S]*?)<\/h1>/
    .exec(html)?.[1]
    .replace(/<[^>]+>/g, '')
    .trim();

describe('placeholder page', () => {
  it('exports an App component', () => {
    expect(typeof App).toBe('function');
  });

  // request.md:60 "a placeholder page"; request.md:50-53 the approved plan (project-plan.md,
  // titled "Ripple: ...") names the app Ripple.
  it('renders a top-level heading naming the app Ripple', () => {
    const Component = App as ComponentType;
    expect(headingText(renderToString(<Component />))).toContain('Ripple');
  });
});
