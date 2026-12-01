import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/terra-ui.css', import.meta.url), 'utf8');
const pin = readFileSync(new URL('../components/PinScreen.tsx', import.meta.url), 'utf8');
const pairs = [["ink","canvas",4.5],["muted","canvas",4.5],["danger-text","canvas",4.5],["primary-text","canvas",4.5],["primary-text","surface",3],["ink","surface",4.5],["ink","soft",4.5],["control-border","canvas",3],["control-border","surface",3],["control-border","soft",3],["focus","canvas",3]];
function luminance(hex) {
  const values = hex.slice(1).match(/../g).map(s => parseInt(s, 16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}
for (const theme of [':root', 'html.dark']) {
  test('PIN semantic contrast: ' + theme, () => {
    const body = css.split(theme + ' {')[1]?.split('}')[0];
    assert.ok(body, 'theme token block');
    const tokens = Object.fromEntries([...body.matchAll(/--terra-([\w-]+):\s*(#[\da-f]{6})/gi)].map(m => [m[1], m[2]]));
    for (const [fg, bg, minimum] of pairs) {
      assert.ok(tokens[fg] && tokens[bg], fg + '/' + bg);
      const values = [luminance(tokens[fg]), luminance(tokens[bg])].sort((a,b) => b-a);
      const ratio = (values[0] + .05) / (values[1] + .05);
      assert.ok(ratio >= minimum, fg + '/' + bg + ': ' + ratio);
    }
  });
}
test('PIN renders with semantic colors and opaque surfaces, without legacy palette', () => {
  for (const selector of ['terra-pin-screen', 'terra-pin-digit', 'terra-pin-status', 'terra-pin-action', 'terra-pin-dot', 'terra-pin-recovery']) assert.ok(pin.includes(selector), selector);
  assert.doesNotMatch(pin, /#[\da-f]{6}|(?:text|bg|border)-(?:blue|red|gray|purple|white)-?\d*/i);
  assert.ok(pin.includes('data-filled={pin.length >= i}'));
  for (const declaration of [".terra-pin-screen { background:var(--terra-canvas); color:var(--terra-ink); }",".terra-pin-icon { background:var(--terra-surface); border-color:var(--terra-border); color:var(--terra-ink); }",".terra-pin-create-icon { color:var(--terra-primary-text); }",".terra-pin-status { color:var(--terra-muted); }",".terra-pin-status.is-error { color:var(--terra-danger-text); }",".terra-pin-dot { background:transparent; border-color:var(--terra-control-border); transition:background-color 120ms,border-color 120ms; }",".terra-pin-dot[data-filled=\"true\"] { background:var(--terra-ink); border-color:var(--terra-ink); }",".terra-pin-digit { background:var(--terra-surface); border-color:var(--terra-control-border); color:var(--terra-ink); }",".terra-pin-digit:active { background:var(--terra-soft); }",".terra-pin-action { color:var(--terra-ink); }",".terra-pin-action:active { background:var(--terra-soft); }",".terra-pin-recovery button { color:var(--terra-primary-text); }",".terra-pin-screen button:focus-visible { outline:2px solid var(--terra-focus); outline-offset:2px; }"]) assert.ok(css.includes(declaration), declaration);
});

test('short PIN layout has higher specificity than later Tailwind utilities', () => {
  const block = css.split('/* PIN-01: preserve access to all controls on short viewports. */')[1]?.split('\n}\n')[0];
  assert.ok(block && block.includes('@media (max-height: 650px)'));
  for (const selector of ['content','header','icon','dots','keypad','grid','recovery']) {
    assert.match(block, new RegExp('\\.terra-pin-screen\\s+\\.terra-pin-' + selector + '\\s*\\{'));
  }
  assert.match(block, /\.terra-pin-screen\s+\.terra-pin-grid\s+button\s*\{/);
});
