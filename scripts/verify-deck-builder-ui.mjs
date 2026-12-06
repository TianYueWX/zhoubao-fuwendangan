// Browser acceptance with public-card and private-deck REST fixtures; no live database writes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import Papa from 'papaparse';
const root=process.cwd(),dist=join(root,'dist'),port=4186,debugPort=9786,app=`http://127.0.0.1:${port}/`,shots=join(root,'shots/deck-builder');
mkdirSync(shots,{recursive:true});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.csv':'text/csv','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.woff2':'font/woff2'};
const server=createServer((req,res)=>{const path=resolve(dist,'.'+new URL(req.url,app).pathname);let file=path.startsWith(dist+'/')&&existsSync(path)&&!statSync(path).isDirectory()?path:join(dist,'index.html');res.setHeader('Content-Type',mime[extname(file)]??'application/octet-stream');res.end(readFileSync(file));});
await new Promise(r=>server.listen(port,'127.0.0.1',r));
const chrome=spawn(process.env.CHROME_PATH??`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell`,['--headless','--disable-gpu','--no-sandbox',`--remote-debugging-port=${debugPort}`,`--user-data-dir=${mkdtempSync('/tmp/rune-builder-ui-')}`,'--window-size=1680,1050','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws,passed=0;
const bases=Papa.parse(readFileSync('public/data/cards_base_rows.csv','utf8'),{header:true,skipEmptyLines:true}).data;
const prints=Papa.parse(readFileSync('public/data/card_prints_rows.csv','utf8'),{header:true,skipEmptyLines:true}).data;
const arcPrint=prints.find(p=>p.card_no_extend==='ARC-001');
if(arcPrint&&!prints.some(p=>p.card_no_extend==='ARC-001a'&&p.language==='SC')) prints.push({...arcPrint,id:'test-arc-sc',card_no_extend:'ARC-001a',language:'SC',is_default:'false'});
if(arcPrint&&!prints.some(p=>p.card_no_extend==='ARC-001a'&&p.language==='EN')) prints.push({...arcPrint,id:'test-arc-en',card_no_extend:'ARC-001a',language:'EN',is_default:'false'});
bases.push({...bases[0],id:'test-neeko',card_no:'OGN-990',card_name_cn:'妮蔻',card_name_en:'Neeko',sub_title_cn:'',sub_title_en:'',card_category:'["传奇"]',card_color_list:'["green"]',champion_tag:'妮蔻',is_banned:'false'});
prints.push({...prints[0],id:'test-neeko-sc',card_id:'test-neeko',card_no_extend:'OGN-990',language:'SC',is_default:'true'});
const setup=`(() => {
  const original=window.fetch.bind(window), cards=${JSON.stringify(bases)}, prints=${JSON.stringify(prints)};
  window.__builderRequests=[];
  window.fetch=async (input,options={})=>{
    const url=new URL(typeof input==='string'?input:input.url,location.href),method=options.method||'GET';
    if(!url.pathname.includes('/rest/v1/')&&!url.pathname.includes('/auth/v1/'))return original(input,options);
    const table=url.pathname.split('/').pop();
    if(url.pathname.includes('/auth/v1/user'))return new Response(JSON.stringify({id:localStorage.getItem('__test_owner')||'11111111-1111-4111-8111-111111111111',app_metadata:{role:'admin'}}),{status:200});
    if(table==='web_decks') {
      const headers=new Headers(options.headers),authorized=headers.get('Authorization')==='Bearer fixture-admin';
      window.__builderRequests.push({method,owner:url.searchParams.get('owner_id'),auth:authorized,updated:url.searchParams.get('updated_at')});
      if(!authorized)return new Response(JSON.stringify({message:'forbidden'}),{status:403});
      let rows=JSON.parse(localStorage.getItem('__test_cloud')||'[]'); const id=url.searchParams.get('id')?.replace(/^eq\\./,''),owner=url.searchParams.get('owner_id')?.replace(/^eq\\./,''),updated=url.searchParams.get('updated_at')?.replace(/^eq\\./,'');
      const selected=rows.filter(r=>(!id||r.id===id)&&(!owner||r.owner_id===owner)&&(!updated||r.updated_at===updated));
      let result=selected;
      if(method==='POST'){const body=JSON.parse(options.body);const row={...body,updated_at:new Date().toISOString()};rows.push(row);result=[row];}
      if(method==='PATCH'){if(localStorage.getItem('__test_conflict'))result=[];else{const body=JSON.parse(options.body);result=selected.map(r=>({...r,...body,updated_at:new Date().toISOString()}));rows=rows.map(r=>result.find(n=>n.id===r.id)||r);}}
      if(method==='DELETE')rows=rows.filter(r=>!selected.some(n=>n.id===r.id));
      localStorage.setItem('__test_cloud',JSON.stringify(rows));return new Response(JSON.stringify(result),{status:200,headers:{'content-range':'0-'+Math.max(0,result.length-1)+'/'+result.length}});
    }
    const source=table==='cards_base'?cards:table==='card_prints'?prints:[];
    const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||1000),rows=source.slice(offset,offset+limit);
    return new Response(JSON.stringify(rows),{status:200,headers:{'content-range':offset+'-'+Math.max(offset,offset+rows.length-1)+'/'+source.length}});
  };
})()`;
try {
  let tabs;for(let i=0;i<40;i++){try{tabs=await(await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();break;}catch{await sleep(250);}}
  if(!tabs)throw new Error('Browser CDP not available');ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  let sequence=0;const pending=new Map(),exceptions=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}else if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.text);};
  const cdp=(method,params={})=>new Promise((r,j)=>{const id=++sequence;const timer=setTimeout(()=>{pending.delete(id);j(new Error('CDP timeout: '+method));},20000);pending.set(id,m=>{clearTimeout(timer);if(m.error)j(new Error(JSON.stringify(m.error)));else r(m.result);});ws.send(JSON.stringify({id,method,params}));});
  await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*']});await cdp('Page.addScriptToEvaluateOnNewDocument',{source:setup});
  const js=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result?.value;};
  const wait=async(expression)=>{for(let i=0;i<70;i++){try{if(await js(expression))return;}catch{/* A page reload can briefly remove the DOM. */}await sleep(150);}throw new Error('Wait failed: '+expression+'\n'+JSON.stringify({page:await js("({url:location.href,text:document.body?.innerText.slice(0,1500)})"),exceptions}));};
  const test=async(name,fn)=>{await fn();passed++;console.log('✓ '+name);};
  const click=async(selector)=>{assert(await js(`Boolean(document.querySelector(${JSON.stringify(selector)}))`),selector);await js(`document.querySelector(${JSON.stringify(selector)}).click()`);await sleep(150);};
  const input=async(selector,value)=>{await js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}));})()`);await sleep(150);};
  const clickText=async(text)=>{assert(await js(`(()=>{const el=[...document.querySelectorAll('button')].find(e=>e.checkVisibility()&&!e.disabled&&e.textContent.trim()===${JSON.stringify(text)});if(!el)return false;el.click();return true})()`),'Button '+text);await sleep(200);};
  const viewport=async(width,height)=>{await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(200);};
  const shot=async(name)=>{const image=await cdp('Page.captureScreenshot',{format:'png'});writeFileSync(join(shots,name+'.png'),Buffer.from(image.data,'base64'));};
  await cdp('Page.navigate',{url:app});await wait("document.querySelectorAll('.home-entries .entry-card').length>=3");
  await test('首页第三入口进入本机卡组库，访客看不到云端入口',async()=>{await clickText('构筑卡组');await wait("document.querySelector('.builder-library')");assert(!(await js("document.body.innerText.includes('我的云端卡组')")));await click('.header-actions .b-primary');await wait("document.querySelectorAll('.pool-card').length>0");});
  await test('选分区并添加卡牌，正式保存允许不完整构筑',async()=>{await input('input[aria-label="卡组名称"]','浏览器验收卡组');await click('.pool-card-art');await clickText('主牌堆0/39');await click('.pool-card-art');await click('.pool-card-art');await click('.pool-card-art');await clickText('保存本机');await wait("JSON.parse(localStorage.getItem('rune.deckbuilder.v1')).decks.length===1");assert.equal(await js("JSON.parse(localStorage.getItem('rune.deckbuilder.v1')).decks[0].zones.main[0].quantity"),3);});
  await test('修改只写草稿，刷新后恢复草稿而不覆盖正式保存',async()=>{await click('[data-zone="main"] .quantity-controls>button:nth-of-type(2)');await sleep(500);const counts=await js("(()=>{const l=JSON.parse(localStorage.getItem('rune.deckbuilder.v1'));return[l.decks[0].zones.main[0].quantity,l.drafts['local:'+l.decks[0].id].zones.main[0].quantity]})()");assert.deepEqual(counts,[3,4]);await cdp('Page.reload');await wait("document.querySelector('.draft-banner')");await clickText('主牌堆4/39');assert.equal(await js("document.querySelector('[data-zone=main] .quantity-controls>span').textContent"),'4');});
  await test('1680 与 2560 桌面全宽，无横向溢出，拖动分隔条',async()=>{for(const width of [1680,2560]){await viewport(width,1050);const r=await js("(()=>{const e=document.querySelector('.deck-builder').getBoundingClientRect();return{width:e.width,body:document.documentElement.scrollWidth,height:document.querySelector('.builder-panels').getBoundingClientRect().height}})()");assert.equal(Math.round(r.width),width);assert(r.body<=width);assert(r.height>700);}await viewport(1680,1050);const r=await js("(()=>{const r=document.querySelector('.panel-divider').getBoundingClientRect();return{x:r.x+5,y:r.y+100}})()");await cdp('Input.dispatchMouseEvent',{type:'mousePressed',x:r.x,y:r.y,button:'left',clickCount:1});await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:620,y:r.y,button:'left',buttons:1});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x:620,y:r.y,button:'left',clickCount:1});assert((await js("Number(document.querySelector('.panel-divider').getAttribute('aria-valuenow'))"))<45);await shot('desktop');});
  await test('筛选弹窗与详情可操作，印版选择只提供 SC',async()=>{await click('.pool-search .b-btn');assert(await js("document.querySelector('dialog').open"));await click('dialog>header button');await click('[data-zone="main"] .entry-label');assert(await js("document.querySelectorAll('.print-option').length>1"));assert(await js("[...document.querySelectorAll('.print-option>.b-btn:first-child')].every(e=>e.textContent.includes('SC')&&!e.textContent.includes('EN'))"));await js("[...document.querySelectorAll('.print-option>.b-btn:first-child')].find(e=>e.textContent.includes('ARC-001a')).click()");await sleep(500);assert(await js("JSON.parse(localStorage.getItem('rune.deckbuilder.v1')).drafts['local:'+location.hash.split('/').pop()].zones.main.some(e=>e.printNo==='ARC-001a'&&e.language==='SC')"));});
  await test('430 与 390 手机上下分屏、独立滚动、展开恢复和键盘调节',async()=>{for(const width of [430,390]){await viewport(width,932);assert((await js('document.documentElement.scrollWidth'))<=width);const r=await js("(()=>{const p=document.querySelector('.pool-panel').getBoundingClientRect(),d=document.querySelector('.deck-panel').getBoundingClientRect();return[p.y,p.bottom,d.y,d.bottom]})()");assert(r[2]>r[1]);assert(r[3]<=933);}await click('[aria-label="展开卡池"]');assert.equal(await js("getComputedStyle(document.querySelector('.deck-panel')).display"),'none');await click('[aria-label="恢复分屏"]');await js("document.querySelector('.panel-divider').focus()");await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown'});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown'});assert.equal(await js("document.querySelector('.panel-divider').getAttribute('aria-valuenow')"),'51');await shot('mobile');});
  await test('卡牌菜单在手机可见范围内展开，移动与卡图视图保留数量',async()=>{await click('[data-zone="main"] .entry-menu>button');await wait("document.querySelector('.entry-menu-items:popover-open')");const r=await js("(()=>{const r=document.querySelector('.entry-menu-items:popover-open').getBoundingClientRect();return{top:r.top,bottom:r.bottom,left:r.left,right:r.right}})()");assert(r.top>=0&&r.bottom<=933&&r.left>=0&&r.right<=390);await clickText('移到备牌');await clickText('备牌4/10');await click('[data-zone="side"] .entry-menu>button');await clickText('移到主牌堆');await clickText('主牌堆4/39');await clickText('卡图');assert.equal(await js("document.querySelector('[data-zone=main] .art-count').textContent"),'×4');await clickText('文字');});
  await test('紧凑文字与卡图在 320 手机和窄桌面分栏保留全部分区及数量操作',async()=>{
    for(const [width,height,narrow] of [[320,932,false],[390,932,false],[1024,900,true],[1680,1050,false]]){
      await viewport(width,height);
      if(narrow){await js("document.querySelector('.panel-divider').focus()");await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Home',code:'Home'});for(let i=0;i<6;i++)await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight'});await sleep(150);}
      for(const view of ['文字','卡图']){
        await clickText(view);
        const state=await js(`(()=>{
          const legend=document.querySelector('[data-zone=legend]').getBoundingClientRect(),champion=document.querySelector('[data-zone=champion]').getBoundingClientRect(),panel=document.querySelector('.deck-panel').getBoundingClientRect();
          return {body:document.documentElement.scrollWidth,identityRow:Math.abs(legend.y-champion.y)<1&&champion.x>legend.x,zones:[...document.querySelectorAll('.deck-zone')].map(e=>e.dataset.zone),entries:[...document.querySelectorAll('.deck-entry')].map(e=>{
            const r=e.getBoundingClientRect(),label=e.querySelector('.entry-label'),controls=e.querySelector('.quantity-controls');
            return {width:r.width,label:label.textContent.trim(),name:label.querySelector('strong').title,buttons:[...controls.querySelectorAll('button')].filter(b=>b.checkVisibility()).map(b=>{const q=b.getBoundingClientRect();return {width:q.width,inside:q.left>=r.left-1&&q.right<=r.right+1&&q.top>=r.top-1&&q.bottom<=r.bottom+1,insidePanel:q.left>=panel.left&&q.right<=panel.right};})};
          })};
        })()`);
        assert(state.body<=width,`${width} ${view}: page overflow`);
        assert(state.identityRow,`${width} ${view}: legend and champion share a row`);
        assert.deepEqual(state.zones,['legend','champion','main','battlefield','rune','side']);
        for(const entry of state.entries){assert.equal(entry.label,entry.name);if(view==='卡图')assert(entry.width<=113,`${width}: oversized card`);assert(entry.buttons.every(b=>b.width>=24&&b.inside&&b.insidePanel),`${width} ${view}: controls outside card ${JSON.stringify(entry)}`);}
      }
      if(narrow){await js("document.querySelector('.panel-divider').focus()");await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Home',code:'Home'});}
    }
    await shot('compact-desktop');await viewport(390,932);await shot('compact-mobile');await clickText('文字');
  });
  await test('文字导入预览保留未知卡，妮蔻在备牌也开启额外传奇',async()=>{await clickText('导入');await input('[aria-label="卡组导入内容"]','RUNE-DECK/1\nName: "妮蔻实验构筑"\n备牌:\n1 "妮蔻" [OGN-990] [OGN-990/SC]\n主牌堆:\n2 "尚未收录" [XXX-999] [XXX-999/EN]\n额外传奇:\n1 "传奇" [OGN-308] [OGN-308/SC]');await clickText('解析并预览');await wait("document.querySelector('.import-zone')");assert(await js("document.querySelector('dialog').innerText.includes('未识别')"));await clickText('导入为新卡组');await wait("document.querySelector('input[aria-label=\"卡组名称\"]').value==='妮蔻实验构筑'");assert(await js("[...document.querySelectorAll('.zone-tabs button')].some(e=>e.textContent.includes('额外传奇'))"));await js("[...document.querySelectorAll('.zone-tabs button')].find(e=>e.textContent.includes('备牌')).click()");await sleep(200);await click('[data-zone="side"] .quantity-controls>button');await js("[...document.querySelectorAll('.zone-tabs button')].find(e=>e.textContent.includes('额外传奇')).click()");await wait("document.querySelector('.deck-zone.inactive')");await sleep(500);assert(await js("JSON.parse(localStorage.getItem('rune.deckbuilder.v1')).drafts['local:'+location.hash.split('/').pop()].zones.additional.length===1"));});
  let snapshotUrl,snapshotDeckId;
  await test('分享快照只读；复制后拥有新 id；浏览器返回时草稿仍保留',async()=>{await click('.builder-crumbs .crumb-current');await wait("document.querySelector('.rail-share')");await click('.rail-share');await wait("document.querySelector('.share-output')");snapshotUrl=await js("document.querySelector('.share-output').value");await click('dialog>header button');await js(`location.href=${JSON.stringify(snapshotUrl)}`);await wait("document.querySelector('.builder-panels.read-only')");assert.equal(await js("document.querySelectorAll('.quantity-controls').length"),0);assert(await js("document.querySelector('.deck-zone.inactive')"));await clickText('复制到我的卡组库');await wait("document.querySelector('input[aria-label=\"卡组名称\"]')");const id=await js("location.hash.split('/').pop()");snapshotDeckId=id;await input('input[aria-label="卡组名称"]','复制后的独立构筑');await js('history.back()');await wait("document.querySelector('.builder-panels.read-only')");assert.equal(await js(`JSON.parse(localStorage.getItem('rune.deckbuilder.v1')).drafts['local:'+${JSON.stringify(id)}].name`),'复制后的独立构筑');});
  await test('TTS、通用码和文字清单分享标签；卡组图片为 A4 模板',async()=>{await js(`location.hash='#/deck/'+${JSON.stringify(snapshotDeckId)}`);await wait("document.querySelector('.rail-share')");await click('.rail-share');await clickText('文字清单');await wait("document.querySelector('.share-output')?.value.startsWith('RUNE-DECK/1')");await clickText('TTS 码');await wait("document.querySelector('.share-output')?.value.includes('OGN-308') || document.querySelector('dialog .b-error')");await clickText('通用卡组码');await wait("document.querySelector('.share-output') || document.querySelector('dialog .b-error')");await clickText('卡组图片');await wait("document.querySelector('.deck-sheet')");assert(await js("document.querySelectorAll('.sheet-sort').length===4 && document.querySelectorAll('.sheet-section').length>0"));assert.equal(await js("document.querySelector('a[download]')"),null);await shot('share-mobile');await click('dialog>header button');});
  await test('卡组库复制、改名、删除均能完成',async()=>{await clickText('卡组库');await wait("document.querySelector('.builder-library')");await click('.library-item-actions>button:nth-child(3)');await input('[aria-label="新的卡组名称"]','已改名卡组');await clickText('保存名称');await wait("!document.querySelector('dialog')");assert(await js("document.querySelector('.builder-library').innerText.includes('已改名卡组')"));const before=await js("JSON.parse(localStorage.getItem('rune.deckbuilder.v1')).decks.length+Object.keys(JSON.parse(localStorage.getItem('rune.deckbuilder.v1')).drafts).length");await click('.library-item-actions>button:nth-child(4)');await clickText('确认删除');await wait("!document.querySelector('dialog')");assert((await js("JSON.parse(localStorage.getItem('rune.deckbuilder.v1')).decks.length+Object.keys(JSON.parse(localStorage.getItem('rune.deckbuilder.v1')).drafts).length"))<before);});
  await test('管理员云端入口、私有请求、保存冲突保留草稿',async()=>{
    await js("localStorage.setItem('riftbound-editorial-session',JSON.stringify({accessToken:'fixture-admin',refreshToken:'fixture-refresh',expiresAt:Date.now()+3600000,email:'fixture@example.org',role:'admin'}))");await cdp('Page.reload');await wait("document.body.innerText.includes('我的云端卡组')");await clickText('我的云端卡组');await sleep(300);assert(await js("window.__builderRequests.some(r=>r.method==='GET'&&r.auth&&r.owner==='eq.11111111-1111-4111-8111-111111111111')"));await click('.header-actions .b-primary');await wait("document.querySelector('input[aria-label=\"卡组名称\"]')");await input('input[aria-label="卡组名称"]','云端验收构筑');await click('.save-menu summary');await clickText('保存到云端');await wait("location.hash.includes('/builder/cloud/') && document.querySelector('input[aria-label=\"卡组名称\"]')?.value==='云端验收构筑'");await input('input[aria-label="卡组名称"]','冲突后保留的草稿');await js("localStorage.setItem('__test_conflict','1')");await clickText('保存云端');await wait("document.querySelector('.builder-error')?.textContent.includes('已被更新')");assert(await js("Object.values(JSON.parse(localStorage.getItem('rune.deckbuilder.v1')).drafts).some(d=>d.name==='冲突后保留的草稿')"));assert(await js("window.__builderRequests.some(r=>r.method==='PATCH'&&r.auth&&r.owner&&r.updated)"));await js("localStorage.removeItem('__test_conflict')");await clickText('保存云端');await wait("document.querySelector('.save-status').textContent.includes('已正式保存到云端')");await shot('admin-cloud');
  });
  await test('云端另存为使用新 id；切换管理员与登出不展示原账号私有内容',async()=>{await click('.save-menu summary');await clickText('云端另存为新卡组');await wait("JSON.parse(localStorage.getItem('__test_cloud')).length===2");const ids=await js("JSON.parse(localStorage.getItem('__test_cloud')).map(r=>[r.id,r.document.id])");assert.notEqual(ids[0][0],ids[1][0]);assert(ids.every(([row,document])=>row===document));await wait("document.querySelector('input[aria-label=\"卡组名称\"]')");await js("localStorage.setItem('__test_owner','22222222-2222-4222-8222-222222222222');const s=JSON.parse(localStorage.getItem('riftbound-editorial-session'));s.email='second@example.org';localStorage.setItem('riftbound-editorial-session',JSON.stringify(s))");await cdp('Page.reload');await wait("document.querySelector('.builder-error')?.textContent.includes('不属于')");assert.equal(await js("document.querySelector('input[aria-label=\"卡组名称\"]')"),null);await clickText('卡组库');await wait("document.querySelector('.builder-library')");await clickText('我的云端卡组');await sleep(350);assert.equal(await js("document.querySelectorAll('.library-deck').length"),0);assert(await js("window.__builderRequests.some(r=>r.owner==='eq.22222222-2222-4222-8222-222222222222')"));await js("localStorage.removeItem('riftbound-editorial-session')");await cdp('Page.reload');await wait("document.querySelector('.builder-library') && !document.body?.innerText.includes('我的云端卡组')");assert(!(await js("document.body.innerText.includes('我的云端卡组')")));});
  await test('卡组详情页：身份带、横置战场、排序弹窗与面包屑回构筑',async()=>{
    await wait("document.querySelector('.library-grid')");
    await js(`(() => { const card=[...document.querySelectorAll('.library-deck')].find(d => { const m=d.textContent.match(/主牌 (\\d+) \\/ 39/); return m && Number(m[1])>0; }); card?.querySelector('.deck-title').click(); })()`);
    await wait("document.querySelector('.detail-rail')");
    assert.equal(await js("document.querySelectorAll('.identity-card').length"),2);
    assert(await js("Boolean(document.querySelector('.identity-runes'))"));
    const zones=await js("[...document.querySelectorAll('.detail-section')].map(s=>s.dataset.zone).join(',')");
    assert(zones.startsWith('battlefield,main'),'sections order '+zones);
    assert(await js("document.querySelectorAll('.entry-grid .deck-entry').length>0"));
    assert.equal(await js("document.querySelectorAll('.rail-actions button').length"),3);
    await click('.rail-tabs button:nth-child(2)');
    await wait("document.querySelector('.cost-chart')");
    await click('.sort-btn');
    await wait("document.querySelector('.sort-rules .sort-rule')");
    assert((await js("document.querySelectorAll('.sort-rule').length"))>=1);
    await clickText('应用');
    await wait("!document.querySelector('dialog')");
    assert(await js("document.querySelector('.sort-btn').textContent.includes('类型')"));
    await click('.rail-actions button');
    await wait("document.querySelector('.builder-crumbs b')");
    assert.equal(await js("document.querySelector('.builder-crumbs b').textContent"),'构筑');
    await click('.builder-crumbs button');
    await wait("document.querySelector('.builder-library')");
  });
  assert.deepEqual(exceptions,[]);console.log(`\n${passed} 项浏览器验收通过；截图位于 shots/deck-builder/。`);
} finally {ws?.close();chrome.kill();server.close();}
