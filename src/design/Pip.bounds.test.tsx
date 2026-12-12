import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { Pip } from './Pip';

// The svg clips at its 0..120 viewBox, so a stroked mark must keep half its width inside.
const VIEWBOX = 120;

describe('Pip stays inside his drawing', () => {
  it('the sleepy "z" starts every stroke at least half a stroke inside the top edge', () => {
    const z = /<path[^>]*data-part="z"[^>]*>/.exec(renderToString(<Pip pose="sleepy" />))![0];
    const halfStroke = Number(/stroke-width="([\d.]+)"/.exec(z)![1]) / 2;
    const starts = [...z.matchAll(/M\s*([\d.]+)[\s,]+([\d.]+)/g)].map(([, x, y]) => [+x, +y]);
    expect(starts.length).toBeGreaterThan(0);
    for (const [x, y] of starts) {
      expect(y).toBeGreaterThanOrEqual(halfStroke);
      expect(x).toBeLessThanOrEqual(VIEWBOX - halfStroke);
    }
  });
});
