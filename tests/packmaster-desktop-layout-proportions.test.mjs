import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../packmaster.css', import.meta.url), 'utf8');

test('desktop shell expands beyond legacy 1440px cap for 1440-1920px viewports', () => {
  const shellMatches = [...css.matchAll(/\.pm-shell\s*\{[^}]*max-width:\s*(\d+)px/gs)];
  assert.ok(shellMatches.length > 0, '.pm-shell must specify a wide desktop max-width');
  const effectiveMaxWidth = Number(shellMatches[shellMatches.length - 1][1]);
  assert.ok(effectiveMaxWidth >= 1800, `Expected .pm-shell max-width >= 1800px, got ${effectiveMaxWidth}px`);
});

test('desktop sidebar width is trimmed cleanly to leave more room for label cards', () => {
  const sidebarMatches = [...css.matchAll(/\.pm-sidebar\s*\{[^}]*width:\s*(\d+)px/gs)];
  assert.ok(sidebarMatches.length > 0, '.pm-sidebar must define width');
  const effectiveWidth = Number(sidebarMatches[sidebarMatches.length - 1][1]);
  assert.ok(effectiveWidth <= 220, `Expected .pm-sidebar width <= 220px, got ${effectiveWidth}px`);
});

test('review grid label stage prevents horizontal scrollbars and scales preview cards cleanly', () => {
  assert.match(css, /\.pm-review-grid-stage\s*\{[^}]*overflow:\s*hidden/s,
    '.pm-review-grid-stage must prevent horizontal scrollbars under label images');
  assert.match(css, /\.pm-review-grid-stage\s*>\s*div\s*\{[^}]*max-width:\s*100%/s,
    'LabelCard preview inside .pm-review-grid-stage must constrain to card width');
  assert.match(css, /aspect-ratio:\s*100\s*\/\s*150/,
    'LabelCard preview must preserve 100:150 label aspect ratio when scaled');
});

test('review grid breakpoints support comfortable multi-column layout on 1280/1440/1920px', () => {
  assert.match(css, /@media\s*\(min-width:\s*1440px\)\s*\{\s*\.pm-review-grid\s*\{\s*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/s,
    '1440px viewport should display 3 comfortable columns');
  assert.match(css, /@media\s*\(min-width:\s*1800px\)\s*\{\s*\.pm-review-grid\s*\{\s*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s,
    '1800px+ viewport should display 4 comfortable columns');
});
