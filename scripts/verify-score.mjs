/* ================================================================
 * scripts/verify-score.mjs
 *
 * 「记分工具」(工具 code: score) 的纯逻辑回归 —— 瘦身版。
 *
 * 只测我们自己写的口径：
 *   · 创建、按侧 +1、按侧撤销（不碰对手、不为负、不设上限）；
 *   · XP 夹在 0–99；
 *   · 所有修改都不改入参（返回新对象）；
 *   · 60 分钟倒计时、超时正计时与格式化；
 *   · 本机存储往返、坏数据忽略、旧版键（历史/旧形状）清理。
 *
 * 不测 UI 与旋转布局 —— 那些靠构建后的浏览器验收。
 * ============================================================== */

import assert from 'node:assert/strict';
import {
  addPoint,
  adjustXp,
  clockOf,
  createState,
  formatCountdown,
  formatDuration,
  formatOvertime,
  isScoreState,
  remainingMs,
  undoPoint
} from '../src/tools/score/model.ts';
import {
  CURRENT_KEY,
  LEGACY_KEYS,
  clearCurrent,
  loadCurrent,
  purgeLegacy,
  saveCurrent
} from '../src/tools/score/storage.ts';
import { MAX_XP, ROUND_MS, STATE_VERSION } from '../src/tools/score/types.ts';

let pass = 0;
let fail = 0;
function check(label, fn) {
  try {
    fn();
    pass += 1;
    console.log(`  ✓ ${label}`);
  } catch (error) {
    fail += 1;
    console.log(`  ✗ ${label}`);
    console.log(`    ${error.message}`);
  }
}

function memoryStorage(seed = []) {
  const map = new Map(seed);
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  };
}

const zeros = (state) => ({
  a: state.sides.a,
  b: state.sides.b
});

console.log('\n== 1. 创建 ==');
check('新场：版本正确、两侧归零、计时起点即当前', () => {
  const state = createState(1000);
  assert.equal(state.v, STATE_VERSION);
  assert.equal(state.startedAt, 1000);
  assert.deepEqual(zeros(state), {
    a: { score: 0, xp: 0 },
    b: { score: 0, xp: 0 }
  });
});

check('两条独立的初始数据', () => {
  const one = createState(1);
  const two = createState(2);
  assert.notEqual(one, two);
  one.sides.a.score = 9;
  assert.equal(two.sides.a.score, 0);
});

console.log('\n== 2. 计分与撤销 ==');
check('+1 只加本侧', () => {
  let state = createState(1000);
  state = addPoint(state, 'a');
  state = addPoint(state, 'a');
  state = addPoint(state, 'b');
  assert.equal(state.sides.a.score, 2);
  assert.equal(state.sides.b.score, 1);
});

check('不设上限：可以加到 8 分以上', () => {
  let state = createState(1000);
  for (let i = 0; i < 12; i += 1) state = addPoint(state, 'a');
  assert.equal(state.sides.a.score, 12);
});

check('撤销只回退自己，对手分数不动', () => {
  let state = createState(1000);
  state = addPoint(state, 'a');
  state = addPoint(state, 'b');
  state = addPoint(state, 'b');
  state = undoPoint(state, 'a');
  assert.equal(state.sides.a.score, 0);
  assert.equal(state.sides.b.score, 2);
});

check('撤销到 0 后不再变负', () => {
  let state = createState(1000);
  state = undoPoint(state, 'a');
  state = undoPoint(state, 'b');
  assert.equal(state.sides.a.score, 0);
  assert.equal(state.sides.b.score, 0);
});

check('修改函数不改入参，返回新对象', () => {
  const base = createState(1000);
  const snapshot = JSON.stringify(base);
  const added = addPoint(base, 'a');
  const undone = undoPoint(added, 'a');
  const xp = adjustXp(base, 'a', 3);
  assert.equal(JSON.stringify(base), snapshot, '入参被改了');
  assert.equal(base.sides.a.score, 0);
  assert.equal(added.sides.a.score, 1);
  assert.equal(undone.sides.a.score, 0);
  assert.equal(xp.sides.a.xp, 3);
});

console.log('\n== 3. XP ==');
check('XP 可增可减', () => {
  let state = createState(1000);
  state = adjustXp(state, 'a', 3);
  state = adjustXp(state, 'b', 5);
  assert.equal(state.sides.a.xp, 3);
  assert.equal(state.sides.b.xp, 5);
  state = adjustXp(state, 'a', -2);
  assert.equal(state.sides.a.xp, 1);
});

check('XP 夹在 0–99', () => {
  let state = createState(1000);
  state = adjustXp(state, 'a', -20);
  assert.equal(state.sides.a.xp, 0);
  state = adjustXp(state, 'a', 500);
  assert.equal(state.sides.a.xp, MAX_XP);
});

check('XP 与比分互不影响', () => {
  let state = createState(1000);
  state = addPoint(state, 'a');
  state = adjustXp(state, 'a', 4);
  assert.equal(state.sides.a.score, 1);
  assert.equal(state.sides.a.xp, 4);
});

console.log('\n== 4. 倒计时与格式化 ==');
check('整轮剩余按 startedAt 计算', () => {
  const state = createState(0);
  assert.equal(remainingMs(state, 0), ROUND_MS);
  assert.equal(remainingMs(state, 60_000), ROUND_MS - 60_000);
  assert.equal(remainingMs(state, ROUND_MS + 1), -1);
});

check('倒计时向上取整，开始瞬间是 60:00', () => {
  assert.equal(formatCountdown(ROUND_MS), '60:00');
  assert.equal(formatCountdown(ROUND_MS - 1), '60:00');
  assert.equal(formatCountdown(3_598_500), '59:59', '不足一秒按一秒算');
  assert.equal(formatCountdown(0), '00:00');
});

check('时长与超时格式', () => {
  assert.equal(formatDuration(59_000), '00:59');
  assert.equal(formatDuration(65_000), '01:05');
  assert.equal(formatDuration(3_723_000), '1:02:03');
  assert.equal(formatOvertime(65_000), '+01:05');
  assert.equal(formatOvertime(-5), '+00:00');
});

check('clockOf：正常、临界、超时三种状态', () => {
  const state = createState(0);
  const normal = clockOf(state, 1000);
  assert.equal(normal.overtime, false);
  assert.equal(normal.warning, false);
  assert.match(normal.text, /^\d{2}:\d{2}$/);

  const warn = clockOf(state, ROUND_MS - 4 * 60_000);
  assert.equal(warn.warning, true);
  assert.equal(warn.overtime, false);

  const over = clockOf(state, ROUND_MS + 65_000);
  assert.equal(over.overtime, true);
  assert.equal(over.warning, false);
  assert.equal(over.text, '+01:05');
});

check('超时后继续正计时，数值持续增长', () => {
  const state = createState(0);
  const first = clockOf(state, ROUND_MS + 1000);
  const second = clockOf(state, ROUND_MS + 61_000);
  assert.equal(first.text, '+00:01');
  assert.equal(second.text, '+01:01');
});

console.log('\n== 5. 数据校验（本机数据可能损坏） ==');
check('正常数据通过校验', () => {
  assert.equal(isScoreState(createState(1)), true);
});

check('缺字段 / 坏版本 / 坏数值被拒绝', () => {
  const good = createState(1000);
  assert.equal(isScoreState(null), false);
  assert.equal(isScoreState(undefined), false);
  assert.equal(isScoreState('x'), false);
  assert.equal(isScoreState({}), false);
  assert.equal(isScoreState({ ...good, v: 1 }), false, '旧版形状要被拒绝');
  assert.equal(isScoreState({ ...good, startedAt: 'nope' }), false);
  assert.equal(isScoreState({ ...good, sides: {} }), false);
  assert.equal(isScoreState({ ...good, sides: { a: good.sides.a } }), false);
  assert.equal(
    isScoreState({ ...good, sides: { ...good.sides, a: { score: -1, xp: 0 } } }),
    false,
    '负分要被拒绝'
  );
  assert.equal(
    isScoreState({ ...good, sides: { ...good.sides, b: { score: 0, xp: 100 } } }),
    false,
    'XP 超 99 要被拒绝'
  );
  assert.equal(
    isScoreState({ ...good, sides: { ...good.sides, a: { score: 1.5, xp: 0 } } }),
    false,
    '非整数比分要被拒绝'
  );
});

console.log('\n== 6. 本机存储 ==');
check('当前场往返', () => {
  const storage = memoryStorage();
  const state = createState(1);
  assert.equal(saveCurrent(state, storage), true);
  assert.deepEqual(loadCurrent(storage), state);
  assert.ok(storage.getItem(CURRENT_KEY));
  clearCurrent(storage);
  assert.equal(loadCurrent(storage), null);
});

check('坏 JSON 与坏结构都当作没有', () => {
  const storage = memoryStorage([[CURRENT_KEY, '{oops']]);
  assert.equal(loadCurrent(storage), null);
  storage.setItem(CURRENT_KEY, JSON.stringify({ v: 1, startedAt: 1, sides: {} }));
  assert.equal(loadCurrent(storage), null, '旧版形状要被忽略');
});

check('localStorage 不可用时不抛错', () => {
  assert.equal(saveCurrent(createState(1), null), false);
  assert.equal(loadCurrent(null), null);
  clearCurrent(null);
  purgeLegacy(null);
});

check('读取时清掉旧版的当前场与历史键', () => {
  const storage = memoryStorage([
    ['riftbound.score.current.v1', JSON.stringify({ v: 1, old: true })],
    ['riftbound.score.history.v1', JSON.stringify([{ savedAt: 1, match: {} }])]
  ]);
  assert.equal(loadCurrent(storage), null, '旧数据不能当成新场');
  for (const key of LEGACY_KEYS) {
    assert.equal(storage.getItem(key), null, `${key} 应被清理`);
  }
});

check('清掉旧键后新键照常工作', () => {
  const storage = memoryStorage([['riftbound.score.history.v1', '[]']]);
  const state = createState(7);
  saveCurrent(state, storage);
  assert.deepEqual(loadCurrent(storage), state);
  assert.equal(storage.getItem('riftbound.score.history.v1'), null);
});

console.log(`\n${'═'.repeat(52)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('═'.repeat(52));
process.exit(fail === 0 ? 0 : 1);
