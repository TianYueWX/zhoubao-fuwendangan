/* ================================================================
 * scripts/verify-score-ui.mjs
 *
 * 「记分工具」(工具 code: score)的构建版浏览器验收。
 *
 * 覆盖:
 *   1. 首页小工具入口 → #/score
 *   2. 准备页：传奇可空、先手必选、开始按钮门禁
 *   3. 对局页：上下分屏、上方 180°、整轮计时、比分/来源/资源
 *   4. 按侧撤销、下一回合、结束本局、开始下一局
 *   5. BO3 三局、2 胜后不能开下一局、结束整场
 *   6. 结果页、本机记录抽屉、逐局资源与用时
 *   7. 刷新恢复当前场（比分/回合/先手），超时正计时
 *   8. 手机 390×664 / 320×568 不裁切、不横向溢出
 *
 * 用法：
 *   1) npm run build:fast
 *   2) npx vite preview --port 4173
 *   3) npm run verify:score-ui
 * 截图输出到 shots/score/（已在 .gitignore 中）。
 * ============================================================== */

import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';

const CHROME =
  process.env.CHROME_PATH ??
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell`;
const PORT = 9788;
const APP = process.env.SCORE_APP ?? 'http://localhost:4173/';
const SHOT_DIR = new URL('../shots/score/', import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(
  CHROME,
  [
    '--headless',
    '--disable-gpu',
    '--no-sandbox',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${mkdtempSync('/tmp/rune-score-verify-')}`,
    '--hide-scrollbars',
    '--window-size=1380,980',
    'about:blank'
  ],
  { stdio: 'ignore' }
);

async function getJson(url, tries = 40) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {
      /* retry */
    }
    await sleep(500);
  }
  throw new Error(`CDP not ready: ${url}`);
}

const tabs = await getJson(`http://127.0.0.1:${PORT}/json/list`);
const tab = tabs.find((item) => item.type === 'page');
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});

let msgId = 0;
const pending = new Map();
const runtimeErrors = [];
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
    return;
  }
  if (message.method === 'Page.javascriptDialogOpening') {
    void cdp('Page.handleJavaScriptDialog', { accept: true });
  }
  if (message.method === 'Runtime.exceptionThrown') {
    runtimeErrors.push(
      message.params?.exceptionDetails?.exception?.description ??
        message.params?.exceptionDetails?.text ??
        'unknown'
    );
  }
};

function cdp(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await cdp('Page.enable');
await cdp('Runtime.enable');
await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });

async function evalJs(expression) {
  const response = await cdp('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  });
  if (response.result?.exceptionDetails) {
    throw new Error(`JS error: ${JSON.stringify(response.result.exceptionDetails).slice(0, 400)}`);
  }
  return response.result?.result?.value;
}

mkdirSync(SHOT_DIR, { recursive: true });
async function shot(name) {
  const result = await cdp('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${SHOT_DIR}/${name}.png`, Buffer.from(result.result.data, 'base64'));
}

let pass = 0;
let fail = 0;
function check(label, ok, extra = '') {
  if (ok) {
    pass += 1;
    console.log(`  ✓ ${label}${extra ? ` — ${extra}` : ''}`);
  } else {
    fail += 1;
    console.log(`  ✗ ${label}${extra ? ` — ${extra}` : ''}`);
  }
}

async function waitFor(expression, tries = 80) {
  for (let i = 0; i < tries; i += 1) {
    if (await evalJs(expression)) return true;
    await sleep(250);
  }
  return false;
}

async function click(selector) {
  const ok = await evalJs(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.click();
    return true;
  })()`);
  await sleep(180);
  return ok;
}

async function clickText(selector, label) {
  const ok = await evalJs(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((node) => node.textContent.trim().includes(${JSON.stringify(label)}));
    if (!el) return false;
    el.click();
    return true;
  })()`);
  await sleep(180);
  return ok;
}

const count = (selector) =>
  evalJs(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
const text = (selector) =>
  evalJs(`document.querySelector(${JSON.stringify(selector)})?.textContent.trim() ?? ''`);
const scoreOf = (side) =>
  evalJs(`document.querySelector('[data-score-side="${side}"] .score-number')?.textContent.trim() ?? ''`);

function state() {
  return evalJs(`(() => {
    const store = window.__scoreStore;
    if (!store || !store.match) return null;
    const match = store.match;
    const game = match.games[match.games.length - 1];
    return {
      id: match.id,
      startedAt: match.startedAt,
      history: store.history.length,
      games: match.games.length,
      first: game.first,
      round: game.round,
      active: game.active,
      scoreA: game.sides.a.score,
      scoreB: game.sides.b.score,
      xpA: game.sides.a.xp,
      ended: !!game.result,
      winner: game.result ? game.result.winner : null,
      events: game.events.length
    };
  })()`);
}

async function fillLegends(a, b) {
  await evalJs(`(() => {
    const inputs = document.querySelectorAll('.legend-field input');
    inputs[0].value = ${JSON.stringify(a)};
    inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
    inputs[1].value = ${JSON.stringify(b)};
    inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(120);
}

async function startMatch(firstLabel = 'A 方先手') {
  await clickText('.pick-btn', firstLabel);
  await click('.start-btn');
  await waitFor(`!!document.querySelector('.score-table')`);
  await sleep(250);
}

/* ════════════ 1. 首页入口与准备页 ════════════ */

console.log('\n== 1. 首页入口与准备页 ==');
await cdp('Page.navigate', { url: APP });
await waitFor(`!!document.querySelector('.shortcut-btn')`);
check(
  '首页小工具条含「记分工具」',
  await evalJs(
    `[...document.querySelectorAll('.shortcut-btn')].some((b) => b.textContent.trim() === '记分工具')`
  )
);
await clickText('.shortcut-btn', '记分工具');
await waitFor(`!!document.querySelector('.score-setup')`);
check('哈希为 #/score', (await evalJs(`location.hash`)) === '#/score');
check('准备页标题正确', (await text('.setup-title')) === '记分工具');
check('未选先手时开始按钮禁用', await evalJs(`document.querySelector('.start-btn').disabled === true`));
await fillLegends('阿狸', '伊瑞莉雅');
await clickText('.pick-btn', 'A 方先手');
check('选完先手后可开始', await evalJs(`document.querySelector('.start-btn').disabled === false`));
await shot('01-setup');

/* ════════════ 2. 对局页基本结构 ════════════ */

console.log('\n== 2. 对局页基本结构 ==');
await click('.start-btn');
await waitFor(`!!document.querySelector('.score-table')`);
await sleep(350);
check('进入对局页', (await count('.score-table')) === 1);
check('上下两侧都在', (await count('[data-score-side]')) === 2);
check('上方 B 侧已旋转', (await evalJs(
  `getComputedStyle(document.querySelector('[data-score-side="b"] .side-inner')).transform !== 'none'`
)));
check('A 侧未旋转', (await evalJs(
  `getComputedStyle(document.querySelector('[data-score-side="a"] .side-inner')).transform === 'none'`
)));
check('两侧显示传奇', (await text('[data-score-side="a"] .side-legend')) === '阿狸');
check('B 侧显示传奇', (await text('[data-score-side="b"] .side-legend')) === '伊瑞莉雅');
check('第 1 局标记', (await text('.st-game')) === '第 1 局');
const clock0 = await text('[data-score-side="a"] .clock-value');
check('整轮倒计时已启动', /^(60:00|59:5\d)$/.test(clock0), clock0);
check('中心显示第 1 回合 A 行动', (await text('[data-center-face="a"] .cf-info')).includes('第 1 回合'));
await shot('02-play-empty');

/* ════════════ 3. 记分、资源、撤销、换回合 ════════════ */

console.log('\n== 3. 记分、资源、撤销、换回合 ==');
await click('[data-score-side="a"] [data-score-source="conquer"]');
check('A 征服 +1', (await scoreOf('a')) === '1');
await click('[data-score-side="a"] [data-score-source="card"]');
check('A 卡牌 +1', (await scoreOf('a')) === '2');
await click('[data-score-side="b"] [data-score-source="hold"]');
check('B 据守 +1', (await scoreOf('b')) === '1');
await click('[data-score-side="a"] .undo-btn');
check('A 撤销只回退自己最后一分', (await scoreOf('a')) === '1' && (await scoreOf('b')) === '1');
await click('[data-score-side="a"] [data-score-source="conquer"]');
await click('[data-score-side="a"] [data-score-source="conquer"]');
check('A 追加到 3 分', (await scoreOf('a')) === '3');
check('目标分刻度显示 /8', (await text('[data-score-side="a"] .score-target')) === '/8');

await click('[data-score-side="a"] [data-resource="xp"] [data-delta="1"]');
await click('[data-score-side="a"] [data-resource="xp"] [data-delta="1"]');
check('XP 加到 2', (await text('[data-score-side="a"] [data-resource="xp"] .res-value')) === '2');
await click('[data-score-side="a"] [data-resource="xp"] [data-delta="-1"]');
check('XP 减到 1', (await text('[data-score-side="a"] [data-resource="xp"] .res-value')) === '1');

await click('[data-center-face="a"] [data-action="next-round"]');
check('下一回合 → 第 2 回合 B 行动', (await text('[data-center-face="a"] .cf-info')).includes('第 2 回合'));
const afterRound = await state();
check('行动玩家切到 B', afterRound.active === 'b');
await click('[data-score-side="b"] [data-score-source="card"]');
check('B 卡牌 +1', (await scoreOf('b')) === '2');
check('得分事件已记录来源与回合', (await state()).events === 5);
await shot('03-play-scored');

/* ════════════ 4. 结束本局 → 开始下一局 ════════════ */

console.log('\n== 4. 结束本局 → 开始下一局 ==');
await click('[data-center-face="a"] [data-action="end-game"]');
await waitFor(`!!document.querySelector('.score-dialog')`);
check('结束本局弹层打开', (await count('.score-dialog')) === 1);
check(
  '默认胜者为比分领先方 A',
  (await text('.score-dialog .pick-option.active b')) === 'A 方'
);
check(
  '默认结束方式为得分结束',
  (await text('.score-dialog .pick-chip.active')) === '得分结束'
);
await click('.score-dialog .btn-brand');
await sleep(300);
const afterGame1 = await state();
check('第 1 局已结束，胜者 A', afterGame1.ended && afterGame1.winner === 'a');
check('比分锁定 3:2', (await scoreOf('a')) === '3' && (await scoreOf('b')) === '2');
check('中心显示本局结束', (await text('[data-center-face="a"] .cf-info')).includes('第 1 局结束'));
check(
  '本局结束后计分按钮禁用',
  await evalJs(`document.querySelector('[data-score-side="a"] [data-score-source="conquer"]').disabled === true`)
);
check('出现「开始下一局」', (await count('[data-center-face="a"] [data-action="next-game"]')) === 1);
await shot('04-end-game');

await click('[data-center-face="a"] [data-action="next-game"]');
await waitFor(`!!document.querySelector('.score-dialog')`);
check(
  '未选先手时不能开始下一局',
  await evalJs(`document.querySelector('.score-dialog .btn-brand').disabled === true`)
);
await clickText('.score-dialog .pick-option', 'B 方先手');
check(
  '按规则建议可一键选败方先手',
  (await text('.score-dialog .dlg-hint')).includes('上一局败方')
);
await click('.score-dialog .btn-brand');
await sleep(300);
const game2 = await state();
check('进入第 2 局', game2.games === 2);
check('新局比分与资源归零', game2.scoreA === 0 && game2.scoreB === 0 && game2.xpA === 0);
check('第 2 局先手为 B', game2.first === 'b' && game2.active === 'b');
check('整轮计时起点未重置', game2.startedAt === afterGame1.startedAt);

/* ════════════ 5. 三局与两胜上限 ════════════ */

console.log('\n== 5. 三局与两胜上限 ==');
await click('[data-score-side="b"] [data-score-source="conquer"]');
await click('[data-score-side="b"] [data-score-source="conquer"]');
await click('[data-score-side="a"] [data-score-source="card"]');
await click('[data-center-face="a"] [data-action="end-game"]');
await waitFor(`!!document.querySelector('.score-dialog')`);
check('第 2 局默认胜者为 B', (await text('.score-dialog .pick-option.active b')) === 'B 方');
await click('.score-dialog .btn-brand');
await sleep(250);
check('前两局 1:1，仍可开第 3 局', (await count('[data-center-face="a"] [data-action="next-game"]')) === 1);

await click('[data-center-face="a"] [data-action="next-game"]');
await waitFor(`!!document.querySelector('.score-dialog')`);
await clickText('.score-dialog .pick-option', 'A 方先手');
await click('.score-dialog .btn-brand');
await sleep(250);
const game3 = await state();
check('进入第 3 局', game3.games === 3 && game3.first === 'a');
await click('[data-score-side="a"] [data-score-source="hold"]');
await click('[data-score-side="a"] [data-score-source="hold"]');
await click('[data-score-side="b"] [data-score-source="conquer"]');
await click('[data-center-face="a"] [data-action="end-game"]');
await waitFor(`!!document.querySelector('.score-dialog')`);
await click('.score-dialog .btn-brand');
await sleep(250);
check('三局打满后不再出现「开始下一局」', (await count('[data-action="next-game"]')) === 0);
check('出现「结束整场」', (await count('[data-center-face="a"] [data-action="end-match"]')) === 1);

/* ════════════ 6. 结束整场与结果页 ════════════ */

console.log('\n== 6. 结束整场与结果页 ==');
await click('[data-center-face="a"] [data-action="end-match"]');
await waitFor(`!!document.querySelector('.score-dialog')`);
check('结束整场弹层显示 BO3 2:1', (await text('.match-summary')).includes('2 : 1'));
check('整场胜者默认 A', (await text('.score-dialog .pick-option.active b')) === 'A 方');
await click('.score-dialog .btn-brand');
await waitFor(`!!document.querySelector('.score-result')`);
check('结果页标题为 A 方胜', (await text('.result-title')) === 'A 方胜');
check('结果页 BO3 比分为 2:1', (await text('.result-score')).replace(/\s+/g, '') === '2:1');
check('结果页列出三局', (await count('.result-games .game-row')) === 3);
check('结果页保留逐局资源', (await count('.result-games .gr-res:not(.gr-src)')) === 3);
check('结果页保留逐局得分来源', (await count('.result-games .gr-src')) === 3);
const firstGameSources = await text('.result-games .game-row:first-child .gr-src');
check(
  '首局来源计数与记录一致',
  firstGameSources.includes('A 征 3') &&
    firstGameSources.includes('据 1') &&
    firstGameSources.includes('卡 1'),
  firstGameSources
);
const endedState = await state();
check('当前场已清空、历史 +1', endedState === null);
const stored = await evalJs(`(() => ({
  current: localStorage.getItem('riftbound.score.current.v1'),
  history: JSON.parse(localStorage.getItem('riftbound.score.history.v1') ?? '[]').length
}))()`);
check('本机当前场已清除', stored.current === null);
check('本机历史写入 1 场', stored.history === 1);
await shot('05-result');

/* ════════════ 7. 本机记录抽屉 ════════════ */

console.log('\n== 7. 本机记录抽屉 ==');
await click('.result-secondary');
await waitFor(`!!document.querySelector('.hist-card')`);
check('记录抽屉打开', (await count('.score-history')) === 1);
check('记录里有 1 场', (await count('.hist-card')) === 1);
check('记录显示双方传奇', (await text('.hist-card')).includes('阿狸') && (await text('.hist-card')).includes('伊瑞莉雅'));
check('记录列出三局', (await count('.hist-card .game-row')) === 3);
check('记录保留逐局资源', (await count('.hist-card .gr-res:not(.gr-src)')) === 3);
check('记录保留逐局得分来源', (await count('.hist-card .gr-src')) === 3);
await shot('06-history');
await click('.drawer-in .sticky button');
await sleep(250);
check('抽屉可关闭', (await count('.score-history')) === 0);

await click('.result-primary');
await waitFor(`!!document.querySelector('.score-setup')`);
check(
  '「再来一场」回到准备页并显示历史场数',
  (await text('.history-link')).includes('1 场')
);

/* ════════════ 8. 刷新恢复与超时正计时 ════════════ */

console.log('\n== 8. 刷新恢复与超时正计时 ==');
await startMatch('A 方先手');
await click('[data-score-side="a"] [data-score-source="conquer"]');
await click('[data-center-face="a"] [data-action="next-round"]');
const beforeReload = await state();
check('刷新前比分/回合已变化', beforeReload.scoreA === 1 && beforeReload.round === 2);
await cdp('Page.reload');
await waitFor(`!!document.querySelector('.score-table')`, 120);
await sleep(350);
const afterReload = await state();
check('刷新后仍在记分页', (await count('.score-table')) === 1);
check('刷新后比分恢复', afterReload.scoreA === 1, `${afterReload.scoreA}`);
check('刷新后回合与行动玩家恢复', afterReload.round === 2 && afterReload.active === 'b');
check('刷新后整轮计时继续', (await text('[data-score-side="a"] .clock-value')).match(/^\d{2}:\d{2}$/) !== null);

await evalJs(`window.__scoreStore.match.startedAt = Date.now() - 61 * 60 * 1000`);
await sleep(1300);
const overtimeText = await text('[data-score-side="a"] .clock-value');
check('超过整轮时长后显示正计时', overtimeText.startsWith('+'), overtimeText);
check(
  '超时状态有独立样式',
  await evalJs(`document.querySelector('[data-score-side="a"] .side-clock').classList.contains('overtime')`)
);
await shot('07-overtime');

await click('.st-end');
await waitFor(`!!document.querySelector('.score-dialog')`);
await click('.dlg-discard');
await sleep(350);
check('放弃本场后回到准备页', (await count('.score-setup')) === 1);
check('放弃不写入历史', (await evalJs(`window.__scoreStore.history.length`)) === 1);
check('放弃后当前场为空', (await state()) === null);

/* ════════════ 9. 手机布局 ════════════ */

console.log('\n== 9. 手机布局 ==');
await startMatch('A 方先手');
await click('[data-score-side="a"] [data-score-source="conquer"]');
await click('[data-score-side="b"] [data-score-source="hold"]');

await cdp('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 664,
  deviceScaleFactor: 1,
  mobile: true
});
await sleep(500);
check('390×664 无横向溢出', await evalJs(`document.documentElement.scrollWidth <= 390`));
check('390×664 对局一屏放下', await evalJs(`document.documentElement.scrollHeight <= window.innerHeight + 2`));
check(
  '390×664 上下两侧都在视口内',
  await evalJs(`(() => {
    const b = document.querySelector('[data-score-side="b"]').getBoundingClientRect();
    const a = document.querySelector('[data-score-side="a"]').getBoundingClientRect();
    return b.top >= -1 && a.bottom <= window.innerHeight + 1 && a.top > b.bottom;
  })()`)
);
check('390×664 计分按钮足够大', await evalJs(
  `document.querySelector('[data-score-side="a"] [data-score-source="conquer"]').getBoundingClientRect().height >= 34`
));
await shot('08-mobile-390');

await cdp('Emulation.setDeviceMetricsOverride', {
  width: 320,
  height: 568,
  deviceScaleFactor: 1,
  mobile: true
});
await sleep(500);
check('320×568 无横向溢出', await evalJs(`document.documentElement.scrollWidth <= 320`));
check('320×568 对局一屏放下', await evalJs(`document.documentElement.scrollHeight <= window.innerHeight + 2`));
check(
  '320×568 两侧仍可见',
  await evalJs(`(() => {
    const b = document.querySelector('[data-score-side="b"]').getBoundingClientRect();
    const a = document.querySelector('[data-score-side="a"]').getBoundingClientRect();
    return b.top >= -1 && a.bottom <= window.innerHeight + 1 && a.height > 160;
  })()`)
);
await shot('09-mobile-320');
await cdp('Emulation.clearDeviceMetricsOverride');

/* ════════════ 汇总 ════════════ */

check('无未捕获运行时异常', runtimeErrors.length === 0, runtimeErrors.slice(0, 2).join(' | '));

console.log(`\n${'═'.repeat(52)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('═'.repeat(52));

chrome.kill();
process.exit(fail === 0 ? 0 : 1);
