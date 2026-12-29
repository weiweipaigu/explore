import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
test('original day/night illustration is decorative and metadata remains canonical',()=>{
 const h=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(h,/<svg class="hero-forest"[^>]*aria-hidden="true"[^>]*focusable="false"/);
 assert.match(h,/assets\/07_Logo\/favicon.png/);
 assert.match(h,/<link rel="canonical" href="https:\/\/explore\.weiweipaigu\.com\/"\s*\/?>/);
 assert.match(h,/id="grid"/);
 assert.match(h,/data-quick="night"/);
});

test('shared shell is opted in without altering the approved hero, route controls or business scripts',()=>{
 const h=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(h, /data-ww-theme-page/);
 assert.match(h, /data-ww-page="explore"/);
 assert.match(h, /shared\/brand-v1\.css/);
 assert.match(h, /shared\/brand-v1\.js/);
 assert.doesNotMatch(h, /<script src="\/explore-theme\.js/);
 const hash=s=>createHash('sha256').update(s).digest('hex');
 assert.equal(hash(h.match(/<header class="wrap">[\s\S]*?<\/main>/)[0]),'b3b8476e8257dc12e504709c2dcf21a2ad478c04a3e5bff5b07d7e0ee26a5a79');
 assert.equal(hash([...h.matchAll(/<script(?: [^>]*?)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).filter(x=>x.trim()).join('\n')),'ca44b833754e9a27210bd04e5997a7492e9428dbec8bbf7c711d8c4f013c5775');
});
