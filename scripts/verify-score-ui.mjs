/* ================================================================
 * scripts/verify-score-ui.mjs
 *
 * 「记分工具」(工具 code: score) 的构建版浏览器验收 —— 瘦身版。
 *
 * 覆盖：
 *   1. 首页入口 → #/score，无准备页直接进计分板；旧版键被清理
 *   2. 上下分屏、上方 180°、中间无操作带
 *   3. +1、按侧撤销、XP 步进与上限
 *   4. 60 分钟倒计时、超时正计时
 *   5. 刷新 → 「继续上一场 / 重新开始」两种走向
 *   6. 最大化：顶栏消失、浏览器返回退出、刷新即退出
 *   7. 手机 390×664 / 320×568 不裁切、不横向溢出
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
const scoreOf = (side) => text(`[data-score-side="${side}"] .score-number`);
const xpOf = (side) => text(`[data-score-side="${side}"] .xp-value`);

function storeSnapshot() {
  return evalJs(`(() => {
    const store = window.__scoreStore;
    if (!store || !store.state) return null;
    return {
      asking: store.asking,
      startedAt: store.state.startedAt,
      scoreA: store.state.sides.a.score,
      scoreB: store.state.sides.b.score,
      xpA: store.state.sides.a.xp,
      xpB: store.state.sides.b.xp
    };
  })()`);
}

function localKeys() {
  return evalJs(`({
    current: localStorage.getItem('riftbound.score.current.v2'),
    legacyCurrent: localStorage.getItem('riftbound.score.current.v1'),
    legacyHistory: localStorage.getItem('riftbound.score.history.v1')
  })`);
}

/* ════════════ 1. 入口与首屏 ════════════ */

console.log('\n== 1. 入口与首屏 ==');
await cdp('Page.navigate', { url: APP });
await waitFor(`!!document.querySelector('.shortcut-btn')`);
check(
  '首页小工具条含「记分工具」',
  await evalJs(
    `[...document.querySelectorAll('.shortcut-btn')].some((b) => b.textContent.trim() === '记分工具')`
  )
);

/* 先塞两条旧数据，验证读取时清理 */
await evalJs(`(() => {
  localStorage.setItem('riftbound.score.history.v1', JSON.stringify([{ savedAt: 1, match: {} }]));
  localStorage.setItem('riftbound.score.current.v1', JSON.stringify({ v: 1, old: true }));
  return true;
})()`);

await clickText('.shortcut-btn', '记分工具');
await waitFor(`!!document.querySelector('.score-shell')`);
await sleep(300);

check('哈希为 #/score', (await evalJs(`location.hash`)) === '#/score');
check('没有准备页，直接是计分板', (await count('.score-shell')) === 1);
check('没有准备页表单', (await count('.score-setup')) === 0);
check('没有中间操作带', (await count('[data-center-face]')) === 0);
check('没有记录抽屉入口', (await count('.hist-card')) === 0);
const keys = await localKeys();
check('旧版当前场键已清理', keys.legacyCurrent === null);
check('旧版历史键已清理', keys.legacyHistory === null);
check('新键已写入', !!keys.current);

/* ════════════ 2. 分屏结构 ════════════ */

console.log('\n== 2. 分屏结构 ==');
check('上下两侧都在', (await count('[data-score-side]')) === 2);
check('上方 B 侧已旋转', await evalJs(
  `getComputedStyle(document.querySelector('[data-score-side="b"] .side-inner')).transform !== 'none'`
));
check('A 侧未旋转', await evalJs(
  `getComputedStyle(document.querySelector('[data-score-side="a"] .side-inner')).transform === 'none'`
));
check('顶栏在', (await count('.score-topbar')) === 1);
check('两侧各一个 +1', (await count('[data-point]')) === 2);
check('两侧各一组 XP', (await count('.xp-row')) === 2);
check('两侧各一个撤销', (await count('.undo-btn')) === 2);
check('倒计时已启动', /^(60:00|59:5\d)$/.test(await text('[data-score-side="a"] .clock-value')), await text('[data-score-side="a"] .clock-value'));
check('两侧倒计时一致',
  (await text('[data-score-side="a"] .clock-value')) === (await text('[data-score-side="b"] .clock-value')));
check('一开始无可撤销，撤销禁用',
  await evalJs(`document.querySelector('[data-score-side="a"] .undo-btn').disabled === true`));
await shot('01-board');

/* ════════════ 3. 计分、撤销、XP ════════════ */

console.log('\n== 3. 计分、撤销、XP ==');
await click('[data-point="a"]');
check('A +1 → 1', (await scoreOf('a')) === '1');
await click('[data-point="a"]');
await click('[data-point="b"]');
check('A=2 B=1', (await scoreOf('a')) === '2' && (await scoreOf('b')) === '1');
check('有分后撤销可用',
  await evalJs(`document.querySelector('[data-score-side="a"] .undo-btn').disabled === false`));

await click('[data-score-side="a"] .undo-btn');
check('A 撤销只回退自己', (await scoreOf('a')) === '1' && (await scoreOf('b')) === '1');
await click('[data-score-side="a"] .undo-btn');
await click('[data-score-side="a"] .undo-btn');
check('撤销到底停在 0', (await scoreOf('a')) === '0');
check('到 0 后撤销再次禁用',
  await evalJs(`document.querySelector('[data-score-side="a"] .undo-btn').disabled === true`));

await click('[data-score-side="a"] [data-delta="1"]');
await click('[data-score-side="a"] [data-delta="1"]');
check('XP 加到 2', (await xpOf('a')) === '2');
await click('[data-score-side="a"] [data-delta="-1"]');
check('XP 减到 1', (await xpOf('a')) === '1');
check('XP 不影响比分', (await scoreOf('a')) === '0');

/* 直接把 XP 顶到 99，验证步进器禁用（点 99 次不现实） */
await evalJs(`window.__scoreStore.state.sides.a.xp = 99`);
await sleep(150);
check('XP 到 99 后加号禁用',
  await evalJs(`document.querySelector('[data-score-side="a"] [data-delta="1"]').disabled === true`));
await evalJs(`window.__scoreStore.state.sides.b.xp = 0`);
await sleep(150);
check('XP 到 0 后减号禁用',
  await evalJs(`document.querySelector('[data-score-side="b"] [data-delta="-1"]').disabled === true`));
await shot('02-scored');

/* ════════════ 4. 倒计时与超时 ════════════ */

console.log('\n== 4. 倒计时与超时 ==');
const before = await storeSnapshot();
await evalJs(`window.__scoreStore.state.startedAt = Date.now() - 61 * 60 * 1000`);
await sleep(1300);
const overText = await text('[data-score-side="a"] .clock-value');
check('超过 60 分钟后转正计时', overText.startsWith('+'), overText);
check('超时有独立样式',
  await evalJs(`document.querySelector('[data-score-side="a"] .side-clock').classList.contains('overtime')`));
await click('[data-point="b"]');
check('超时后仍能记分', (await scoreOf('b')) === '2');
await shot('03-overtime');

/* ════════════ 5. 刷新：继续 / 重新开始 ════════════ */

console.log('\n== 5. 刷新询问 ==');
const beforeReload = await storeSnapshot();
await cdp('Page.reload');
await waitFor(`!!document.querySelector('.score-shell')`, 120);
await sleep(350);

check('刷新后弹出询问', (await count('.score-dialog')) === 1);
check('询问不可关闭（无关闭按钮）', (await count('.score-dialog .sd-close')) === 0);
check('询问里有比分', (await text('.resume-summary')).includes(`${beforeReload.scoreA} : ${beforeReload.scoreB}`));
check('后台比分未丢', (await scoreOf('a')) === String(beforeReload.scoreA));
const askingState = await storeSnapshot();
check('询问期间 asking=true', askingState.asking === true);

await click('.score-dialog [data-action="continue"]');
await sleep(300);
check('「继续上一场」关掉询问', (await count('.score-dialog')) === 0);
check('继续后比分保持', (await scoreOf('a')) === String(beforeReload.scoreA));
const continued = await storeSnapshot();
check('继续后计时起点不变', continued.startedAt === beforeReload.startedAt);
check('继续后 XP 保持', continued.xpA === beforeReload.xpA);

await cdp('Page.reload');
await waitFor(`!!document.querySelector('.score-dialog')`, 120);
await sleep(300);
check('再次刷新又问一次', (await count('.score-dialog')) === 1);
await click('.score-dialog [data-action="restart"]');
await sleep(350);
const restarted = await storeSnapshot();
check('「重新开始」关掉询问', (await count('.score-dialog')) === 0);
check('重新开始后比分归零', restarted.scoreA === 0 && restarted.scoreB === 0);
check('重新开始后 XP 归零', restarted.xpA === 0 && restarted.xpB === 0);
check('重新开始后计时从头走',
  /^(60:00|59:5\d)$/.test(await text('[data-score-side="a"] .clock-value')),
  await text('[data-score-side="a"] .clock-value'));
await shot('04-restart');

/* ════════════ 6. 最大化 ════════════ */

console.log('\n== 6. 最大化 ==');
await click('[data-point="a"]');
const maxBase = await storeSnapshot();
await click('.st-btn');
await sleep(350);
check('点最大化后顶栏消失', (await count('.score-topbar')) === 0);
check('最大化后两侧撑满整屏', await evalJs(
  `Math.abs(document.querySelector('.score-shell').getBoundingClientRect().height - window.innerHeight) <= 1`
));
check('最大化后比分仍在', (await scoreOf('a')) === String(maxBase.scoreA));
await shot('05-maximized');

await evalJs(`history.back()`);
const backOk = await waitFor(`!!document.querySelector('.score-topbar')`, 20);
check('浏览器返回退出最大化', backOk);
check('返回后比分不变', (await scoreOf('a')) === String(maxBase.scoreA));

await click('.st-btn');
await sleep(300);
check('再次进入最大化', (await count('.score-topbar')) === 0);
await cdp('Page.reload');
await waitFor(`!!document.querySelector('.score-shell')`, 120);
await sleep(350);
check('刷新后强制回普通模式', (await count('.score-topbar')) === 1);
check('刷新后 history.state 不残留最大化',
  await evalJs(`!(history.state && history.state.scoreMax === true)`));
/* 这次刷新同样会问一句，先关掉再做布局验收 */
if ((await count('.score-dialog')) === 1) {
  await click('.score-dialog [data-action="continue"]');
  await sleep(250);
}

/* ════════════ 7. 手机布局 ════════════ */

console.log('\n== 7. 手机布局 ==');
await cdp('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 664,
  deviceScaleFactor: 1,
  mobile: true
});
await sleep(500);
check('390×664 无横向溢出', await evalJs(`document.documentElement.scrollWidth <= 390`));
check('390×664 一屏放下', await evalJs(`document.documentElement.scrollHeight <= window.innerHeight + 2`));
check('390×664 上下两侧都在视口内', await evalJs(`(() => {
  const b = document.querySelector('[data-score-side="b"]').getBoundingClientRect();
  const a = document.querySelector('[data-score-side="a"]').getBoundingClientRect();
  return b.top >= -1 && a.bottom <= window.innerHeight + 1 && a.top >= b.bottom - 1;
})()`));
check('390×664 +1 按钮足够大', await evalJs(
  `document.querySelector('[data-point="a"]').getBoundingClientRect().height >= 46`
));
await shot('06-mobile-390');

await cdp('Emulation.setDeviceMetricsOverride', {
  width: 320,
  height: 568,
  deviceScaleFactor: 1,
  mobile: true
});
await sleep(500);
check('320×568 无横向溢出', await evalJs(`document.documentElement.scrollWidth <= 320`));
check('320×568 一屏放下', await evalJs(`document.documentElement.scrollHeight <= window.innerHeight + 2`));
check('320×568 两侧仍可见', await evalJs(`(() => {
  const b = document.querySelector('[data-score-side="b"]').getBoundingClientRect();
  const a = document.querySelector('[data-score-side="a"]').getBoundingClientRect();
  return b.top >= -1 && a.bottom <= window.innerHeight + 1 && a.height > 150;
})()`));
await shot('07-mobile-320');
await cdp('Emulation.clearDeviceMetricsOverride');

/* ════════════ 汇总 ════════════ */

check('无未捕获运行时异常', runtimeErrors.length === 0, runtimeErrors.slice(0, 2).join(' | '));

console.log(`\n${'═'.repeat(52)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('═'.repeat(52));

chrome.kill();
process.exit(fail === 0 ? 0 : 1);
