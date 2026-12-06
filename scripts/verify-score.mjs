/* ================================================================
 * scripts/verify-score.mjs
 *
 * 「记分工具」(工具 code: score)的纯逻辑回归。
 *
 * 只测我们自己写的口径，不测浏览器：
 *   · 创建/夹取、得分与按侧撤销、资源上下限、回合切换；
 *   · 局末/下一局/场末、BO3 的三局上限与两胜上限、平局不计胜局；
 *   · 整轮剩余与超时格式、逐局用时；
 *   · 本机存储往返、坏数据忽略、历史上限。
 *
 * 不测 UI 与旋转布局 —— 那些要靠构建后的浏览器验收。
 * ============================================================== */

import assert from 'node:assert/strict';
import {
  addScore,
  adjustResource,
  canStartNextGame,
  createMatch,
  currentGame,
  endGame,
  endMatch,
  formatCountdown,
  formatDateTime,
  formatDuration,
  formatOvertime,
  gameElapsedMs,
  isMatchState,
  lastScoreEvent,
  matchElapsedMs,
  matchIsDecided,
  matchRemainingMs,
  matchWins,
  nextRound,
  otherSide,
  setActive,
  startNextGame,
  suggestedWinner,
  undoScore
} from '../src/tools/score/model.ts';
import {
  CURRENT_KEY,
  HISTORY_KEY,
  clearCurrent,
  clearHistory,
  loadCurrent,
  loadHistory,
  pushHistory,
  saveCurrent,
  saveHistory
} from '../src/tools/score/storage.ts';
import { MAX_HISTORY } from '../src/tools/score/types.ts';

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

function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  };
}

const input = () => ({
  legends: { a: '  阿狸 ', b: '  ' },
  targetScore: 8,
  roundMinutes: 60,
  first: 'a'
});

console.log('\n== 1. 创建与夹取 ==');
check('默认创建一局，先手即当前行动', () => {
  const match = createMatch(input(), 1000, 'm1');
  assert.equal(match.v, 1);
  assert.equal(match.id, 'm1');
  assert.equal(match.createdAt, 1000);
  assert.equal(match.games.length, 1);
  const game = currentGame(match);
  assert.equal(game.first, 'a');
  assert.equal(game.active, 'a');
  assert.equal(game.round, 1);
  assert.equal(game.result, null);
  assert.deepEqual(game.sides, {
    a: { score: 0, xp: 0, mana: 0, energy: 0 },
    b: { score: 0, xp: 0, mana: 0, energy: 0 }
  });
});

check('传奇去空白，空串保留', () => {
  const match = createMatch(input(), 1000, 'm1');
  assert.equal(match.config.legends.a, '阿狸');
  assert.equal(match.config.legends.b, '');
});

check('目标分夹在 8–11', () => {
  assert.equal(createMatch({ ...input(), targetScore: 1 }, 1, 'x').config.targetScore, 8);
  assert.equal(createMatch({ ...input(), targetScore: 99 }, 1, 'x').config.targetScore, 11);
  assert.equal(createMatch({ ...input(), targetScore: 10.4 }, 1, 'x').config.targetScore, 10);
});

check('整轮时长夹在 10–180', () => {
  assert.equal(createMatch({ ...input(), roundMinutes: 1 }, 1, 'x').config.roundMinutes, 10);
  assert.equal(createMatch({ ...input(), roundMinutes: 999 }, 1, 'x').config.roundMinutes, 180);
});

console.log('\n== 2. 得分、来源与按侧撤销 ==');
check('三种来源都记进事件', () => {
  let match = createMatch(input(), 1000, 'm2');
  match = addScore(match, 'a', 'conquer', 2000);
  match = addScore(match, 'b', 'hold', 3000);
  match = addScore(match, 'a', 'card', 4000);
  const game = currentGame(match);
  assert.equal(game.sides.a.score, 2);
  assert.equal(game.sides.b.score, 1);
  assert.deepEqual(game.events.map((e) => e.source), ['conquer', 'hold', 'card']);
  assert.deepEqual(game.events.map((e) => e.side), ['a', 'b', 'a']);
  assert.deepEqual(game.events.map((e) => e.round), [1, 1, 1]);
});

check('撤销只回退本侧最后一条', () => {
  let match = createMatch(input(), 1000, 'm2');
  match = addScore(match, 'a', 'conquer', 2000);
  match = addScore(match, 'b', 'hold', 3000);
  match = addScore(match, 'a', 'card', 4000);
  match = undoScore(match, 'a');
  const game = currentGame(match);
  assert.equal(game.sides.a.score, 1);
  assert.equal(game.sides.b.score, 1);
  assert.deepEqual(game.events.map((e) => e.source), ['conquer', 'hold']);
  assert.deepEqual(lastScoreEvent(match, 'a')?.event.source, 'conquer');
});

check('撤销到 0 后不再变负', () => {
  let match = createMatch(input(), 1000, 'm2');
  match = addScore(match, 'a', 'conquer', 2000);
  match = undoScore(match, 'a');
  match = undoScore(match, 'a');
  assert.equal(currentGame(match).sides.a.score, 0);
  assert.equal(currentGame(match).events.length, 0);
});

check('撤销不修改传入的旧对象', () => {
  const base = createMatch(input(), 1000, 'm2');
  const scored = addScore(base, 'a', 'conquer', 2000);
  const undone = undoScore(scored, 'a');
  assert.equal(currentGame(base).sides.a.score, 0);
  assert.equal(currentGame(scored).sides.a.score, 1);
  assert.equal(currentGame(undone).sides.a.score, 0);
});

check('换回合同时切换行动玩家并累加回合', () => {
  let match = createMatch(input(), 1000, 'm3');
  match = addScore(match, 'a', 'conquer', 2000);
  match = nextRound(match);
  const game = currentGame(match);
  assert.equal(game.round, 2);
  assert.equal(game.active, 'b');
  assert.deepEqual(game.events.map((e) => e.round), [1]);
  const after = addScore(match, 'b', 'hold', 3000);
  assert.equal(currentGame(after).events[1].round, 2);
});

check('可手动指定行动玩家', () => {
  let match = createMatch(input(), 1000, 'm3');
  match = setActive(match, 'b');
  assert.equal(currentGame(match).active, 'b');
});

console.log('\n== 3. 浮动资源 ==');
check('资源可增可减，并夹在 0–99', () => {
  let match = createMatch(input(), 1000, 'm4');
  match = adjustResource(match, 'a', 'xp', 3);
  match = adjustResource(match, 'a', 'mana', 1);
  match = adjustResource(match, 'b', 'energy', 2);
  assert.equal(currentGame(match).sides.a.xp, 3);
  assert.equal(currentGame(match).sides.a.mana, 1);
  assert.equal(currentGame(match).sides.b.energy, 2);
  match = adjustResource(match, 'a', 'xp', -9);
  assert.equal(currentGame(match).sides.a.xp, 0);
  match = adjustResource(match, 'a', 'xp', 500);
  assert.equal(currentGame(match).sides.a.xp, 99);
});

check('局结束后不能再改分或资源', () => {
  let match = createMatch(input(), 1000, 'm4');
  match = addScore(match, 'a', 'conquer', 2000);
  match = endGame(match, 'a', 'score', 3000);
  const ended = match;
  match = addScore(match, 'b', 'hold', 4000);
  match = adjustResource(match, 'a', 'xp', 5);
  match = undoScore(match, 'a');
  assert.equal(currentGame(match).sides.a.score, 1);
  assert.equal(currentGame(match).sides.b.score, 0);
  assert.equal(currentGame(match).sides.a.xp, 0);
  assert.deepEqual(match, ended);
});

console.log('\n== 4. 局末、下一局与 BO3 ==');
check('结束本局记录胜者/方式/时间', () => {
  let match = createMatch(input(), 1000, 'm5');
  match = endGame(match, 'b', 'concede', 5000);
  const game = currentGame(match);
  assert.deepEqual(game.result, { winner: 'b', type: 'concede' });
  assert.equal(game.endedAt, 5000);
  assert.deepEqual(matchWins(match), { a: 0, b: 1 });
  assert.equal(canStartNextGame(match), true);
});

check('平局强制记作平局方式，且不计胜局', () => {
  let match = createMatch(input(), 1000, 'm5');
  match = endGame(match, 'draw', 'penalty', 5000);
  assert.deepEqual(currentGame(match).result, { winner: 'draw', type: 'draw' });
  assert.deepEqual(matchWins(match), { a: 0, b: 0 });
});

check('下一局归零，先手与计时按新局传入', () => {
  let match = createMatch(input(), 1000, 'm6');
  match = addScore(match, 'a', 'conquer', 2000);
  match = adjustResource(match, 'a', 'mana', 2);
  match = endGame(match, 'a', 'score', 3000);
  match = startNextGame(match, 'b', 4000);
  assert.equal(match.games.length, 2);
  const game = currentGame(match);
  assert.equal(game.first, 'b');
  assert.equal(game.active, 'b');
  assert.equal(game.round, 1);
  assert.deepEqual(game.sides, {
    a: { score: 0, xp: 0, mana: 0, energy: 0 },
    b: { score: 0, xp: 0, mana: 0, energy: 0 }
  });
  assert.equal(game.events.length, 0);
  assert.equal(game.startedAt, 4000);
  assert.equal(match.startedAt, 1000, '整轮计时起点不变');
});

check('本局未结束时不能开下一局', () => {
  const match = createMatch(input(), 1000, 'm6');
  const same = startNextGame(match, 'b', 2000);
  assert.equal(same.games.length, 1);
});

check('2:0 后不能开第三局，参考胜者为主队', () => {
  let match = createMatch(input(), 1000, 'm7');
  match = endGame(match, 'a', 'score', 2000);
  match = startNextGame(match, 'b', 3000);
  match = endGame(match, 'a', 'score', 4000);
  assert.equal(matchWins(match).a, 2);
  assert.equal(canStartNextGame(match), false);
  assert.equal(matchIsDecided(match), true);
  assert.equal(suggestedWinner(match), 'a');
  assert.equal(startNextGame(match, 'b', 5000).games.length, 2);
});

check('1:1 后第三局平局 → 整场平局，且不能开第四局', () => {
  let match = createMatch(input(), 1000, 'm8');
  match = endGame(match, 'a', 'score', 2000);
  match = startNextGame(match, 'b', 3000);
  match = endGame(match, 'b', 'score', 4000);
  match = startNextGame(match, 'a', 5000);
  match = endGame(match, 'draw', 'draw', 6000);
  assert.equal(match.games.length, 3);
  assert.equal(canStartNextGame(match), false);
  assert.equal(matchIsDecided(match), true);
  assert.equal(suggestedWinner(match), 'draw');
});

check('结束整场写入胜者与结束时刻', () => {
  let match = createMatch(input(), 1000, 'm9');
  match = endGame(match, 'a', 'score', 2000);
  match = endMatch(match, 'a', 3000);
  assert.equal(match.endedAt, 3000);
  assert.equal(match.winner, 'a');
});

console.log('\n== 5. 计时格式 ==');
check('整轮剩余按配置计算', () => {
  const match = createMatch({ ...input(), roundMinutes: 60 }, 0, 'm10');
  assert.equal(matchRemainingMs(match, 0), 3_600_000);
  assert.equal(matchRemainingMs(match, 60_000), 3_540_000);
  assert.equal(matchRemainingMs(match, 3_600_001), -1);
});

check('本局用时按局起止计算，整场用时独立', () => {
  let match = createMatch(input(), 0, 'm10');
  match = endGame(match, 'a', 'score', 42_000);
  assert.equal(gameElapsedMs(currentGame(match), 99_000), 42_000);
  assert.equal(matchElapsedMs(match, 90_000), 90_000);
  assert.equal(matchElapsedMs(match, 0), 0);
});

check('倒计时/时长/超时格式', () => {
  assert.equal(formatCountdown(3_600_000), '60:00');
  assert.equal(formatCountdown(3_599_001), '60:00');
  assert.equal(formatDuration(3_599_000), '59:59');
  assert.equal(formatDuration(3_723_000), '1:02:03');
  assert.equal(formatOvertime(65_000), '+01:05');
  assert.equal(formatOvertime(-5), '+00:00');
  assert.match(formatDateTime(0), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
});

console.log('\n== 6. 损坏数据校验 ==');
check('正常整场通过校验', () => {
  assert.equal(isMatchState(createMatch(input(), 1, 'ok')), true);
});

check('缺字段/坏枚举/超局数被拒绝', () => {
  const good = createMatch(input(), 1, 'ok');
  assert.equal(isMatchState(null), false);
  assert.equal(isMatchState({}), false);
  assert.equal(isMatchState({ ...good, v: 2 }), false);
  assert.equal(isMatchState({ ...good, games: [] }), false);
  assert.equal(isMatchState({ ...good, winner: 'c' }), false);
  assert.equal(isMatchState({ ...good, config: { ...good.config, targetScore: 7 } }), false);
  const badGame = JSON.parse(JSON.stringify(good));
  badGame.games[0].events.push({ id: 'e', side: 'a', source: 'cheat', round: 1, at: 1 });
  assert.equal(isMatchState(badGame), false);
  const fourGames = JSON.parse(JSON.stringify(good));
  fourGames.games.push(fourGames.games[0], fourGames.games[0], fourGames.games[0]);
  assert.equal(isMatchState(fourGames), false);
});

console.log('\n== 7. 本机存储 ==');
check('当前场往返', () => {
  const storage = memoryStorage();
  const match = createMatch(input(), 1, 'store1');
  assert.equal(saveCurrent(match, storage), true);
  assert.deepEqual(loadCurrent(storage), match);
  assert.ok(storage.getItem(CURRENT_KEY));
  clearCurrent(storage);
  assert.equal(loadCurrent(storage), null);
});

check('坏 JSON 与坏结构都当作没有', () => {
  const storage = memoryStorage();
  storage.setItem(CURRENT_KEY, '{oops');
  assert.equal(loadCurrent(storage), null);
  storage.setItem(CURRENT_KEY, JSON.stringify({ v: 1, id: 'x' }));
  assert.equal(loadCurrent(storage), null);
});

check('历史往返、按时间倒序、过滤坏行', () => {
  const storage = memoryStorage();
  const first = endMatch(endGame(createMatch(input(), 1, 'h1'), 'a', 'score', 2), 'a', 3);
  const second = endMatch(endGame(createMatch(input(), 10, 'h2'), 'b', 'score', 20), 'b', 30);
  const rows = [
    { savedAt: 100, match: first },
    { savedAt: 200, match: second },
    { savedAt: 300, match: { bad: true } }
  ];
  assert.equal(saveHistory(rows, storage), true);
  const loaded = loadHistory(storage);
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].match.id, 'h2');
  assert.equal(loaded[1].match.id, 'h1');
  assert.ok(storage.getItem(HISTORY_KEY));
  clearHistory(storage);
  assert.deepEqual(loadHistory(storage), []);
});

check('历史上限 100 场，新记录在前', () => {
  let history = [];
  for (let i = 0; i < MAX_HISTORY + 5; i += 1) {
    const match = endMatch(createMatch(input(), i, `cap-${i}`), 'a', i);
    history = pushHistory(history, match, i);
  }
  assert.equal(history.length, MAX_HISTORY);
  assert.equal(history[0].match.id, `cap-${MAX_HISTORY + 4}`);
  assert.equal(history[history.length - 1].match.id, 'cap-5');
});

console.log('\n== 8. 辅助 ==');
check('对手侧与当前局', () => {
  assert.equal(otherSide('a'), 'b');
  assert.equal(otherSide('b'), 'a');
  const match = createMatch(input(), 1, 'aux');
  assert.equal(currentGame(match), match.games[0]);
});

console.log(`\n${'═'.repeat(52)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('═'.repeat(52));
process.exit(fail === 0 ? 0 : 1);
