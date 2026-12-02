import test from 'node:test';
import assert from 'node:assert/strict';

function calculateDynamicFence(rawCode) {
  const backtickMatches = rawCode.match(/`+/g) || [];
  let maxBackticks = 2;
  for (const m of backtickMatches) {
    if (m.length > maxBackticks) maxBackticks = m.length;
  }
  return '`'.repeat(Math.max(3, maxBackticks + 1));
}

test('Standard code block uses 3 backticks', () => {
  const code = 'const x = 42;\nconsole.log(x);';
  assert.equal(calculateDynamicFence(code), '```');
});

test('Code block containing triple backticks expands to 4 backticks (H22)', () => {
  const code = '```javascript\nconsole.log("nested code block");\n```';
  assert.equal(calculateDynamicFence(code), '````');
});

test('Code block containing 4 backticks expands to 5 backticks', () => {
  const code = '````markdown\nNested 4 backticks\n````';
  assert.equal(calculateDynamicFence(code), '`````');
});
