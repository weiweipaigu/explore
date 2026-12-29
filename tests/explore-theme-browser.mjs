// Browser QA for generated artifact; never query production route/event tables.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
const root=resolve('qa-site'),out=resolve('qa-explore');
await mkdir(out,{recursive:true});
const routes=JSON.parse(await readFile('tests/mock-routes.json','utf8'));
// These newly published rows are intentionally absent from the static manifest.
for(let i=0;i<10;i++)routes.push({...routes[0],id:100+i,title:'測試｜額外路線 '+i,sort_order:10+i,additional_event_types:[],route_group_key:null});
routes.find(r=>r.id===109).description='   ';
routes.find(r=>r.id===3).updated_at='2027-03-15T01:00:00Z';
const events=[{id:903,route_id:27,event_date:'2027-03-22',start_time:'18:00',status:'open',event_type:'night'},{id:901,route_id:1,event_date:'2027-03-20',start_time:'10:00',status:'open',event_type:'family_day'},{id:904,route_id:1,event_date:'2027-03-23',start_time:'10:00',status:'open',event_type:'adult'},{id:902,route_id:2,event_date:'2027-03-21',start_time:'18:00',status:'closed',event_type:'night'},{id:905,route_id:2,event_date:'2027-03-21',start_time:'20:00',status:'closed',event_type:'night'},{id:906,route_id:2,event_date:'2027-03-24',start_time:'18:00',status:'closed',event_type:'night'},{id:907,route_id:2,event_date:'2027-03-26',start_time:'18:00',status:'closed',event_type:'night'},{id:908,route_id:1,event_date:'2027-03-18',start_time:'10:00',status:'closed',event_type:'family_day'}];
const mock='window.supabase={createClient(){const rows='+JSON.stringify({routes,events})+';return {storage:{from(){return {getPublicUrl(p){return {data:{publicUrl:"/qa-covers/"+p.split("/").pop()}}}}}},from(key){if(!Object.hasOwn(rows,key))throw Error("Unexpected table");return {select(){return this},eq(){return this},order(){return this},not(){return this},in(){return this},gte(){return this},then(resolve){resolve({data:rows[key],error:null})}}}}}};';
// Use the deployed shared shell bytes; use a local checkout when supplied.
const shared=new Map();
for(const path of ['shared/brand-v1.css','shared/brand-v1.js','assets/07_Logo/logo.webp','assets/07_Logo/favicon.png']){
 const data=process.env.WW_ASSET_DIR?await readFile(resolve(process.env.WW_ASSET_DIR,path)):await (async()=>{const r=await fetch('https://www.weiweipaigu.com/'+path);assert.ok(r.ok,path);return Buffer.from(await r.arrayBuffer());})();
 shared.set('/'+path,data);
}
const server=createServer(async(req,res)=>{
 const p=new URL(req.url,'http://127.0.0.1').pathname;
 try{
  if(p.startsWith('/qa-covers/')){
   const filename=p.split('/').pop();
   if(!/^[a-z0-9-]+\.webp$/.test(filename))return res.writeHead(400).end();
   const cover=process.env.WW_COVER_DIR?await readFile(resolve(process.env.WW_COVER_DIR,filename)):null;
   if(cover)return res.writeHead(200,{'content-type':'image/webp'}).end(cover);
   return res.writeHead(200,{'content-type':'image/svg+xml'}).end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#709581"/><path d="M0 250L130 90l80 90 70-60 120 130v50H0Z" fill="#274a3d"/><text x="200" y="270" fill="white" font-size="20" text-anchor="middle">QA cover</text></svg>');
  }
  if(shared.has(p))return res.writeHead(200,{'content-type':p.endsWith('.css')?'text/css':p.endsWith('.js')?'text/javascript':p.endsWith('.webp')?'image/webp':'image/png'}).end(shared.get(p));
  const file=resolve(root,'.'+p+(p.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+sep))return res.writeHead(403).end();
  let data=await readFile(file);
  const kind=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'application/json';
  if(p==='/'){
   let html=data.toString();
   html=html.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2"\s*><\/script>/,'<script>'+mock+'</script>');
   if(!html.includes('window.supabase={createClient'))throw Error('Failed to mock public API');
   data=html;
  }
  if(file.endsWith('.html'))data=data.toString().replaceAll('https://www.weiweipaigu.com/shared/brand-v1','/shared/brand-v1').replaceAll('https://www.weiweipaigu.com/assets/07_Logo/','/assets/07_Logo/').replace(/src="https:\/\/aexhjnpskprtvpqbxriy\.supabase\.co\/storage\/v1\/object\/public\/route-images\/covers\/([^"]+)"/g,'src="/qa-covers/$1"');
  res.writeHead(200,{'content-type':kind}).end(data);
 }catch(e){res.writeHead(500).end(String(e));}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=await mkdtemp(resolve(tmpdir(),'explore-chrome-'));
const chrome=spawn(process.env.CHROME_BIN||'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws,log='';chrome.stderr.on('data',b=>log=(log+b).slice(-3000));chrome.on('error',e=>log+=e.message);
try{
 let port;for(let i=0;i<200&&chrome.exitCode===null;i++){try{port=Number((await readFile(resolve(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);if(port)break;}catch{}await sleep(100);}
 assert.ok(port,'Chrome startup '+log);
 const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
 let seq=0;const pending=new Map(),errors=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text+' '+(m.params.exceptionDetails.exception?.description||''));});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 await call('Runtime.enable');await call('Page.enable');await call('Network.enable');await call('Network.setBlockedURLs',{urls:['*aexhjnpskprtvpqbxriy.supabase.co/rest/v1/*','*cdn.jsdelivr.net/npm/@supabase*']});
 await call('Emulation.setTimezoneOverride',{timezoneId:'Asia/Taipei'});
 const ev=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 let oldScript;const base='http://127.0.0.1:'+server.address().port+'/';
 const mockFetch='const actualFetch=window.fetch;window.fetch=function(input,options){const u=new URL(typeof input==="string"?input:input.url,location.href);if(u.hostname==="aexhjnpskprtvpqbxriy.supabase.co"&&u.pathname.startsWith("/rest/v1/")){const rows='+JSON.stringify({routes,events})+';const table=u.pathname.split("/").pop();const r=rows[table];if(!r)throw Error("Unexpected API "+table);const id=(u.searchParams.get(table==="routes"?"id":"route_id")||"").replace("eq.","");return Promise.resolve(new Response(JSON.stringify(id?r.filter(e=>String(table==="routes"?e.id:e.route_id)===id):r),{headers:{"Content-Type":"application/json"}}));}return actualFetch.call(window,input,options);};';
 async function shot(name,mobile){
  await ev("(async()=>{const imgs=[...document.querySelectorAll('img')];imgs.forEach(img=>img.loading='eager');await Promise.race([Promise.all(imgs.map(img=>img.decode().catch(()=>{}))),new Promise(r=>setTimeout(r,6500))]);})()");
  await ev("window.scrollTo({top:0,behavior:'instant'})");await sleep(150);
  const metrics=await call('Page.getLayoutMetrics'),size=metrics.cssContentSize;
  const s=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:size.width,height:Math.min(size.height,mobile?1640:1240),scale:1}});
  await writeFile(resolve(out,name+'.png'),Buffer.from(s.data,'base64'));
 }
 for(const [mode,time] of [['day','2027-03-15T02:00:00Z'],['night','2027-03-15T12:00:00Z']]){
  if(oldScript)await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:oldScript});
  oldScript=(await call('Page.addScriptToEvaluateOnNewDocument',{source:'{const OriginalDate=Date;const mockNow=OriginalDate.parse('+JSON.stringify(time)+');window.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:[mockNow]));}static now(){return mockNow;}};'+mockFetch+'}'})).identifier;
  for(const [label,width,height,mobile] of [['desktop',1280,1000,false],['mobile',390,844,true],['narrow',320,640,true]]){
   await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
   await call('Page.navigate',{url:base});
   let ready=false;for(let i=0;i<80;i++){ready=await ev("document.querySelectorAll('#grid article').length===12 && document.documentElement.dataset.wwTheme").catch(()=>false);if(ready)break;await sleep(100);}assert.ok(ready,'mock routes load '+mode+label);
   const state=await ev(`(()=>{const d=document.documentElement,art=document.querySelector('.hero-forest'),card=document.querySelector('.compact-card'),button=document.querySelector('[data-quick]'),q=document.querySelector('#q');return {theme:d.dataset.wwTheme,day:getComputedStyle(art.querySelector('.day-detail')).display,night:getComputedStyle(art.querySelector('.night-detail')).display,bg:getComputedStyle(document.body).backgroundColor,card:getComputedStyle(card).backgroundColor,overflow:d.scrollWidth>innerWidth,field:q.getBoundingClientRect().height>=44,button:button.getBoundingClientRect().height>=44,link:document.querySelector('#route-1 .detail-action').getAttribute('href'),columns:getComputedStyle(document.querySelector('#grid')).gridTemplateColumns.split(' ').length,group:document.querySelector('#route-8')?.textContent,duplicate:!!document.querySelector('#route-27'),compact:!document.querySelector('#grid .facts')&&!document.querySelector('#grid details')&&!document.querySelector('#grid .booking-link'),more:!document.querySelector('#showMore').hidden}})()`);
   assert.equal(state.theme,mode);assert.equal(state.day==='none',mode==='night');assert.equal(state.night==='none',mode==='day');assert.equal(state.bg,mode==='day'?'rgb(243, 246, 245)':'rgb(20, 40, 50)');assert.equal(state.card,mode==='day'?'rgb(255, 255, 255)':'rgb(29, 53, 62)');
   assert.ok(!state.overflow&&state.field&&state.button&&state.compact&&state.more&&!state.duplicate);assert.equal(state.link,'/routes/1/');assert.equal(await ev("document.querySelector('#route-3 .detail-action').getAttribute('href')"),'/?route=3');assert.equal(state.columns,label==='desktop'?4:label==='mobile'?2:1);assert.match(state.group,/親子/);assert.match(state.group,/夜觀/);assert.match(state.group,/大人/);assert.match(state.group,/開放報名 1 場/);assert.equal(await ev("document.querySelector('#route-8 .detail-action').getAttribute('href')"),'/routes/27/');
   const dates=await ev(`(()=>{const summary=id=>{const el=document.querySelector('#route-'+id+' .compact-status');return {dates:[...el.querySelectorAll('time')].map(n=>[n.dateTime,n.textContent]),state:el.querySelector('.compact-state')?.textContent||el.textContent}};return {open:summary(1),closed:summary(2),none:summary(3),group:summary(8),overflow:[...document.querySelectorAll('.compact-footer')].some(el=>el.scrollWidth>el.clientWidth)}})()`);
   assert.deepEqual(dates.open,{dates:[['2027-03-20','3/20（六）'],['2027-03-23','3/23（二）']],state:'開放報名 2 場'});
   assert.deepEqual(dates.closed,{dates:[['2027-03-21','3/21（日）'],['2027-03-24','3/24（三）']],state:'尚未開放報名 · 另 1 日'});
   assert.deepEqual(dates.none,{dates:[],state:'暫無近期場次'});
   assert.deepEqual(dates.group,{dates:[['2027-03-22','3/22（一）']],state:'開放報名 1 場'});
   assert.equal(dates.overflow,false);
   for(let i=0;i<80;i++){if(await ev("document.querySelector('#grid .cover img')?.naturalWidth>0"))break;await sleep(100);}
   assert.ok(await ev("document.querySelector('#grid .cover img')?.naturalWidth>0"),"mock route cover must display");
   const shell=await ev(`(()=>{const h=document.querySelector('.ww-header'),f=document.querySelector('.ww-footer'),select=h.querySelector('select');return {links:[...h.querySelectorAll('.ww-nav a')].map(a=>a.dataset.wwLink),current:h.querySelector('[aria-current=page]').dataset.wwLink,theme:select.value,enabled:!select.disabled,legal:[...f.querySelectorAll('a')].map(a=>a.href)}})()`);
   assert.deepEqual(shell.links,['home','explore','calendar','shopping','about']);assert.equal(shell.current,'explore');assert.ok(shell.enabled);assert.equal(shell.theme,'auto');
   assert.deepEqual(shell.legal,['https://privacy.weiweipaigu.com/','https://terms.weiweipaigu.com/']);
   if(label!=='narrow')await shot(mode+'-'+label,mobile);
   if(label==='desktop'){
    assert.ok(await ev("document.querySelector('.ww-brand img').src.endsWith('/logo.webp')&&document.querySelector('link[rel=icon]').href.endsWith('/favicon.png')&&[...document.querySelectorAll('.ww-nav a')].some(a=>a.href==='https://shopping.weiweipaigu.com/'&&a.textContent.includes('撒野好物'))"));
    await ev("(()=>{const s=document.querySelector('[data-ww-theme-control]');s.value='"+(mode==='day'?'night':'day')+"';s.dispatchEvent(new Event('change'))})()");
    assert.equal(await ev("document.documentElement.dataset.wwTheme"),mode==='day'?'night':'day');
    await ev("(()=>{const s=document.querySelector('[data-ww-theme-control]');s.value='auto';s.dispatchEvent(new Event('change'))})()");
    assert.equal(await ev("document.documentElement.dataset.wwTheme"),mode);
    await ev("document.querySelector('[data-quick=adult]').click()");
    assert.ok(await ev("document.querySelectorAll('#grid article').length===3&&document.querySelector('#route-1 .compact-state').textContent==='開放報名 1 場'&&document.querySelector('#route-1 time').dateTime==='2027-03-23'&&document.querySelector('#route-8 .compact-status').textContent==='暫無近期場次'"),'adult suitability must not count family or night sessions');
    await ev("const age=document.querySelector('#age');age.value='35';age.dispatchEvent(new Event('input'))");
    assert.ok(await ev("document.querySelectorAll('#grid article').length===3"));
    await ev("document.querySelector('[data-quick=open]').click()");
    assert.ok(await ev("document.querySelectorAll('#grid article').length===1&&document.querySelector('#route-1')"));
    await ev("document.querySelector('#reset').click()");
    await ev("document.querySelector('[data-quick=night]').click()");
    assert.ok(await ev("document.querySelectorAll('#grid article').length===2&&document.querySelector('#route-2')&&document.querySelector('#route-27 .detail-action').getAttribute('href')==='/routes/27/'&&!document.querySelector('.booking-link')"));
    await ev("document.querySelector('#reset').click();const q=document.querySelector('#q');q.value='仙跡岩';q.dispatchEvent(new Event('input'));");
    assert.ok(await ev("document.querySelectorAll('#grid article').length===1&&document.querySelector('#route-1')"));
    await ev("document.querySelector('#reset').click()");
    assert.ok(await ev("document.querySelectorAll('#grid article').length===12"));
    assert.ok(await ev("!document.querySelector('button[data-share]')&&!document.querySelector('#grid').textContent.includes('複製路線連結')"));
    await ev("document.querySelector('#showMore').click()");
    assert.ok(await ev("document.querySelectorAll('#grid article').length===14&&document.querySelector('#showMore').hidden&&document.querySelector('#route-109 .detail-action').getAttribute('href')==='/?route=109'"));
    await call('Page.navigate',{url:base+'?route=109'});
    let fallbackReady=false;for(let j=0;j<80;j++){fallbackReady=await ev("document.querySelector('#grid.route-detail-mode #route-109 .facts')!==null").catch(()=>false);if(fallbackReady)break;await sleep(100);}
    assert.ok(fallbackReady,'freshly published route works before static build');
    assert.equal(await ev("document.querySelector('#route-109 .route-description').textContent"),'這是一條僅供版型驗收的測試路線。');
    assert.ok(await ev("document.querySelector('#route-109 .route-description').checkVisibility()"));
    await call('Page.navigate',{url:base+'?route=1'});
    let targetReady=false;for(let j=0;j<80;j++){targetReady=await ev("document.querySelector('#grid.route-detail-mode #route-1 .facts')!==null").catch(()=>false);if(targetReady)break;await sleep(100);}
    assert.ok(targetReady,'legacy query opens full live detail');
    assert.equal(await ev("document.querySelector('#route-1 .route-description').textContent"),'僅供日夜畫面驗收，非正式活動。');
    assert.ok(await ev("document.querySelector('#route-1 .route-description').checkVisibility()&&document.querySelectorAll('#route-1 .route-description').length===1&&!document.querySelector('#route-1').textContent.includes('這是一條僅供版型驗收的測試路線。')&&![...document.querySelectorAll('#route-1 summary')].some(s=>s.textContent.includes('詳細介紹'))&&document.querySelector('#route-1').textContent.includes('測試交通資訊')"));
    await call('Page.navigate',{url:base+'routes/1/'});
    let detailReady=false;for(let j=0;j<60;j++){detailReady=await ev("document.querySelector('#sessions a[href=\"https://booking.weiweipaigu.com/?event=901\"]')&&document.documentElement.dataset.wwTheme").catch(()=>false);if(detailReady)break;await sleep(100);}
    assert.ok(detailReady,'generated route detail and session link');
    assert.equal(await ev("document.querySelector('#route-content .route-description').textContent"),'僅供日夜畫面驗收，非正式活動。');
    assert.ok(await ev("document.querySelector('#route-content .route-description').checkVisibility()&&document.querySelectorAll('#route-content .route-description').length===1&&!document.querySelector('#route-content').textContent.includes('這是一條僅供版型驗收的測試路線。')&&document.querySelector('#route-content').textContent.includes('測試交通資訊')"));
    const detail=await ev("({theme:document.documentElement.dataset.wwTheme,bg:getComputedStyle(document.body).backgroundColor,facts:getComputedStyle(document.querySelector('.route-facts div')).backgroundColor,overflow:document.documentElement.scrollWidth>innerWidth,canonical:document.querySelector('link[rel=canonical]').href})");
    assert.deepEqual(detail,{theme:mode,bg:state.bg,facts:mode==='day'?'rgb(232, 239, 236)':'rgb(32, 62, 69)',overflow:false,canonical:'https://explore.weiweipaigu.com/routes/1/'});
    assert.ok(await ev("document.querySelector('.ww-header[data-ww-page=explore]')&&document.querySelector('.ww-footer a[href=\"https://terms.weiweipaigu.com/\"]')&&document.querySelector('.route-page footer a[href=\"/\"]')"));
    // Manual preference persists between list and route detail within this origin.
    await ev("(()=>{const s=document.querySelector('[data-ww-theme-control]');s.value='"+(mode==='day'?'night':'day')+"';s.dispatchEvent(new Event('change'))})()");
    await call('Page.navigate',{url:base+'routes/27/'});
    for(let i=0;i<80;i++){if(await ev("document.querySelector('#sessions a[href=\"https://booking.weiweipaigu.com/?event=903\"]')&&document.documentElement.dataset.wwTheme").catch(()=>false))break;await sleep(100);}
    assert.equal(await ev("document.documentElement.dataset.wwTheme"),mode==='day'?'night':'day');
    await ev("(()=>{const s=document.querySelector('[data-ww-theme-control]');s.value='auto';s.dispatchEvent(new Event('change'))})()");
    assert.equal(await ev("document.documentElement.dataset.wwTheme"),mode);
    await call('Page.navigate',{url:base+'routes/1/'});
    for(let i=0;i<80;i++){if(await ev("document.querySelector('#sessions a[href=\"https://booking.weiweipaigu.com/?event=901\"]')&&document.documentElement.dataset.wwTheme").catch(()=>false))break;await sleep(100);}
    for(let i=0;i<80;i++){if(await ev("document.querySelector('.route-page .cover img')?.naturalWidth>0"))break;await sleep(100);}
    assert.ok(await ev("document.querySelector('.route-page .cover img')?.naturalWidth>0"));
    await shot(mode+'-route-detail',false);
    await call('Page.navigate',{url:base+'routes/27/'});
    let groupReady=false;for(let j=0;j<80;j++){groupReady=await ev("document.querySelector('.variant-nav a[href=\"/routes/8/\"]')&&document.querySelector('.variant-nav a[aria-current=page]').getAttribute('href')==='/routes/27/'&&document.querySelector('#sessions a[href=\"https://booking.weiweipaigu.com/?event=903\"]')").catch(()=>false);if(groupReady)break;await sleep(100);}
    assert.ok(groupReady,'variant route retains its own page and correct session');
    await call('Page.navigate',{url:base+'routes/2/'});
    let shortReady=false;for(let j=0;j<80;j++){shortReady=await ev("document.querySelector('#route-content .route-description')?.textContent==='測試夜間路線。'").catch(()=>false);if(shortReady)break;await sleep(100);}
    assert.ok(shortReady,'generated route with no long text retains existing short text');
    assert.ok(await ev("document.querySelector('#route-content .route-description').checkVisibility()"));

   }
   if(label!=='desktop'){
    await call('Page.navigate',{url:base+'routes/27/'});
    let ready=false;for(let i=0;i<80;i++){ready=await ev("document.querySelector('#sessions a[href=\"https://booking.weiweipaigu.com/?event=903\"]')&&document.documentElement.dataset.wwTheme").catch(()=>false);if(ready)break;await sleep(100);}
    assert.ok(ready,'mobile generated route ready');
    assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true);
    assert.equal(await ev("document.documentElement.dataset.wwTheme"),mode);
    assert.ok(await ev("document.querySelector('.ww-footer a[href=\"https://privacy.weiweipaigu.com/\"]')&&document.querySelector('.variant-nav a[aria-current=page]').getAttribute('href')==='/routes/27/'"));
    if(label==='mobile')await shot(mode+'-mobile-route-detail',true);
   }
   console.log(mode,label,'OK');
  }
 }
 assert.deepEqual(errors,[],'uncaught errors');
 console.log('Explore day/night 320/390/1280, search and filters, booking links, generated route details passed.');
}finally{ws?.close();chrome.kill();server.close();await sleep(250);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
