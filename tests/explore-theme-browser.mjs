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
const events=[{id:901,route_id:1,event_date:'2027-03-20',start_time:'10:00',status:'open'},{id:902,route_id:2,event_date:'2027-03-21',start_time:'18:00',status:'closed'}];
const mock='window.supabase={createClient(){const rows='+JSON.stringify({routes,events})+';return {storage:{from(){return {getPublicUrl(p){return {data:{publicUrl:"https://aexhjnpskprtvpqbxriy.supabase.co/storage/v1/object/public/route-images/"+p}}}}}},from(key){if(!Object.hasOwn(rows,key))throw Error("Unexpected table");return {select(){return this},eq(){return this},order(){return this},not(){return this},in(){return this},gte(){return this},then(resolve){resolve({data:rows[key],error:null})}}}}}};';
const server=createServer(async(req,res)=>{
 const p=new URL(req.url,'http://127.0.0.1').pathname;
 try{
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
 await call('Runtime.enable');await call('Page.enable');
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
   let ready=false;for(let i=0;i<80;i++){ready=await ev("document.querySelectorAll('#grid article').length===3 && document.documentElement.dataset.forestTheme").catch(()=>false);if(ready)break;await sleep(100);}assert.ok(ready,'mock routes load '+mode+label);
   const state=await ev(`(()=>{const d=document.documentElement,art=document.querySelector('.hero-forest'),card=document.querySelector('.card'),button=document.querySelector('[data-quick]'),q=document.querySelector('#q');return {theme:d.dataset.forestTheme,day:getComputedStyle(art.querySelector('.day-detail')).display,night:getComputedStyle(art.querySelector('.night-detail')).display,bg:getComputedStyle(document.body).backgroundColor,card:getComputedStyle(card).backgroundColor,overflow:d.scrollWidth>innerWidth,field:q.getBoundingClientRect().height>=44,button:button.getBoundingClientRect().height>=44,link:document.querySelector('.booking-link').href,directoryHidden:!document.querySelector('.discovery[aria-label="路線索引"]'),detailHidden:!document.querySelector('#route-1 a[href="/routes/1/"]'),summary:document.querySelector('#route-1 details summary')?.textContent}})()`);
   assert.equal(state.theme,mode);assert.equal(state.day==='none',mode==='night');assert.equal(state.night==='none',mode==='day');assert.equal(state.bg,mode==='day'?'rgb(247, 245, 239)':'rgb(24, 45, 52)');assert.equal(state.card,'rgb(255, 255, 255)');
   assert.ok(await ev(`(()=>{const card=document.querySelector('#route-1'),facts=card.querySelector('.facts'),note=facts.querySelector('.fact-note'),transport=[...facts.querySelectorAll('.fact-wide')].find(e=>e.textContent.includes('交通方式')),tokens=[...transport.querySelectorAll('.fact-token')];return note.textContent.includes('有部分樓梯段差較高，上下需家長協助')&&getComputedStyle(note).gridColumnStart==='1'&&getComputedStyle(note).gridColumnEnd==='-1'&&tokens.length===4&&tokens.every(t=>getComputedStyle(t).whiteSpace==='nowrap'&&t.scrollWidth<=t.clientWidth+1)&&facts.scrollWidth<=facts.clientWidth+1&&!card.querySelector('[data-share]');})()`),'long age note spans full width and transport wraps only between complete labels');
   assert.ok(!state.overflow&&state.field&&state.button);assert.equal(state.link,'https://booking.weiweipaigu.com/?event=901');assert.ok(state.directoryHidden&&state.detailHidden);assert.equal(state.summary,'詳細介紹與交通資訊');
   if(label!=='narrow')await shot(mode+'-'+label,mobile);
   if(label==='desktop'){
    await ev("document.querySelector('[data-quick=night]').click()");
    assert.ok(await ev("document.querySelectorAll('#grid article').length===1&&document.querySelector('#route-2')&&!document.querySelector('.booking-link')"));
    await ev("document.querySelector('#reset').click();const q=document.querySelector('#q');q.value='仙跡岩';q.dispatchEvent(new Event('input'));");
    assert.ok(await ev("document.querySelectorAll('#grid article').length===1&&document.querySelector('#route-1')"));
    await ev("document.querySelector('#reset').click()");
    assert.ok(await ev("document.querySelectorAll('#grid article').length===3"));
    assert.ok(await ev("!document.querySelector('button[data-share]')&&!document.querySelector('#grid').textContent.includes('複製路線連結')"));
    await call('Page.navigate',{url:base+'?route=1'});
    let targetReady=false;for(let j=0;j<80;j++){targetReady=await ev("document.querySelector('#route-1.route-target')!==null").catch(()=>false);if(targetReady)break;await sleep(100);}
    assert.ok(targetReady,'shared route focuses its card');
    await call('Page.navigate',{url:base+'routes/1/'});
    let detailReady=false;for(let j=0;j<60;j++){detailReady=await ev("document.querySelector('#sessions a[href=\"https://booking.weiweipaigu.com/?event=901\"]')&&document.documentElement.dataset.forestTheme").catch(()=>false);if(detailReady)break;await sleep(100);}
    assert.ok(detailReady,'generated route detail and session link');
    const detail=await ev("({theme:document.documentElement.dataset.forestTheme,bg:getComputedStyle(document.body).backgroundColor,facts:getComputedStyle(document.querySelector('.route-facts div')).backgroundColor,overflow:document.documentElement.scrollWidth>innerWidth,canonical:document.querySelector('link[rel=canonical]').href})");
    assert.deepEqual(detail,{theme:mode,bg:state.bg,facts:'rgb(246, 247, 242)',overflow:false,canonical:'https://explore.weiweipaigu.com/routes/1/'});
    await shot(mode+'-route-detail',false);
   }
   console.log(mode,label,'OK');
  }
 }
 assert.deepEqual(errors,[],'uncaught errors');
 console.log('Explore day/night 320/390/1280, search and filters, booking links, generated route details passed.');
}finally{ws?.close();chrome.kill();server.close();await sleep(250);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
