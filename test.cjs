const fs=require("fs"),vm=require("vm"),assert=require("assert");
const js=new vm.Script(fs.readFileSync("yt.js","utf8"));
const url="https://www.youtube.com/api/timedtext?lang=en&signature=SECRET%20%2F&format=srv3&tlang=zh-Hans";
const clean=url.split("&tlang")[0];
const body='<timedtext format="3"><body><p t="123" d="1000"><s>Hello world.</s></p></body></timedtext>';
const store=new Map(),logs=[];
function run(mode,u=url,status,kind="ok"){
 const results=[],timers=[];
 function http(o,cb){
 assert(/^https:\/\/translate\.(?:googleapis|google)\.com\//.test(o.url) && o.url.includes("tl=zh-CN"));
 assert(!JSON.stringify(o).includes("SECRET"));
 assert(o.timeout<=4000);
 if(kind==="timeout")return;
 const q=new URLSearchParams(o.body||new URL(o.url).search).get("q");
 cb(null,{status:kind==="ok"?200:302,headers:{}},JSON.stringify([[[q.replace("Hello world.","你好。")]]]));
 }
 js.runInNewContext({$request:{url:u,method:"GET"},$response:status?{status,body}:undefined,$argument:{mode},$persistentStore:{read:k=>store.get(k),write:(v,k)=>{store.set(k,v);return true}},$httpClient:{get:http,post:http},console:{log:x=>logs.push(x)},setTimeout:(f,t)=>timers.push([t,f]),$done:x=>results.push(x)});
 timers.sort((a,b)=>a[0]-b[0]).forEach(x=>x[1]());
 assert.equal(results.length,1);return results[0];
}
for(const s of [200,403,429]){
 assert.deepEqual(run("observe",url,s),{});
 if(s!==429)assert.deepEqual(run("single"),{});
}
for(const path of ["player","search","login","ads"])assert.deepEqual(run("single",url.replace("timedtext",path)),{});
for(const kind of ["timeout","redirect","ok","dual"]){
 for(const k of store.keys())if(k.includes("cache"))store.delete(k);
 const mode=kind==="dual"?"dual":"single";
 const r=run(mode).response;
 assert.equal(r.status,302);assert.equal(r.headers.Location,clean);
 const out=run(mode,clean,200,mode==="dual"?"ok":kind);
 console.log(kind,out.body,logs.slice(-2));
 if(["timeout","redirect"].includes(kind))assert.deepEqual(out,{});
 else {assert(out.body.includes("你好") && out.body.includes('t="123"'));assert.equal(out.body.includes("Hello"),mode==="dual")}
 assert.deepEqual(run(mode,clean,200),{});
}
assert(!/SECRET|Hello|https:/.test(logs.join("")));
const pluginText=fs.readFileSync("YouTube.plugin","utf8");
const hooks=pluginText.split("\n").filter(line=>/^(request|response) if /.test(line));
assert.equal(hooks.length,2);
for(const line of hooks){
 const match=line.match(/~= \/(.*)\/ then script\("([^"]+)", \{(.*)\}\) with /);
 assert(match);
 const [,guard,script,params]=match;
 const re=new RegExp(guard);
 assert(re.test(url)&&!re.test(url.replace("timedtext","timedtext2")));
 assert(script.endsWith("/yt.js"));
 assert(params.includes("${mode}"));
}
assert(hooks[1].includes("requires_body=true"));
assert.equal(pluginText.match(/https:\/\/raw.githubusercontent.com[^"]+/g).length,4);

const secret=require("crypto").randomBytes(18).toString("hex");
const cfg={mode:"dual",engine:"deepseek",telemetryToken:"a".repeat(64),apiKey:secret,base:"https://api.deepseek.com",model:"deepseek-flash"};
const fixture='<timedtext format="3"><head><pen id="4" sz="100"/></head><body>'+
 ['I was','going home.','She left','and came back','later.'].map((t,i)=>
 '<p t="'+(i*1000+(i===4?2000:0))+'" d="890" w="1"><s t="0">'+t+'</s></p>').join("")+
 '<p t="9000" d="12"><s> </s></p></body></timedtext>';
function check(opt,kind,xml=fixture,keep=false,requestURL=clean){
 if(!keep)for(const k of store.keys())if(k.includes("cache"))store.delete(k);
 if(!opt.keepBudget)store.delete("yt.loon.v3.budget.cny");
 if (!opt.autoTranslate) assert.equal(run(opt.mode).response.status,302);
 const out=[],requests=[],events=[],cloud=[];
 let clock=0,parallel=0,peak=0,completedAt;
 const epoch=Date.now();
 class Clock extends Date {static now(){return epoch+clock}}
 const later=(f,t)=>events.push([clock+t,f]);
 function handle(o,cb){
   if (o.url.includes("workers.dev")) {
     cloud.push(o);
     if (opt.cloudTrap) throw Error("auxiliary network unavailable");
     if (o.url.endsWith("/reserve") && kind!=="budget-offline")
       cb(null,{status:kind==="budget-full"?429:200},JSON.stringify({remaining_microcny:990000,reserved_microcny:10000}));
     if (o.url.endsWith("/settle"))
       cb(null,{status:200},JSON.stringify({remaining_microcny:999449,cost_microcny:551}));
     return;
   }
   requests.push(o);parallel++;peak=Math.max(peak,parallel);
   const ai=o.url.includes("api.deepseek.com");
   let reply,status=200,headers={};
   if(ai){
     const p=JSON.parse(o.body);
     const input=JSON.parse(p.messages[1].content);
     let translations=input.groups.flat().map(v=>({id:v.id,text:"译"+v.id+"<&"})).reverse();
     if(kind==="missing")translations.pop();
     if(kind==="dup")translations[1]=translations[0];
     if(kind==="foreign")translations[0].id=100000;
     if(kind==="echo")translations[0].text=secret;
     if(kind==="timeout" || (kind==="asr-partial" && requests.length>1)){
       later(()=>cb(null,{status},'{}'),9000);return;
     }
     if(kind==="redirect")status=302;
     reply=JSON.stringify({choices:[{message:{content:JSON.stringify({translations})}}],
       usage:kind==="usage" ? {prompt_tokens:100,prompt_cache_hit_tokens:25,completion_tokens:50}:undefined});
     if(kind==="broken"||kind==="both")reply='bad';
   }else{
     if (kind==="post-denied" && o.body) status=500;
     if (["google-redirect","google-sorry","google-alien"].includes(kind) && o.url.includes("googleapis.com") && o.body) {
       status=302;
       headers.lOcAtIoN=kind==="google-sorry"?"https://www.google.com/sorry/index?q=PRIVATE":
         kind==="google-alien"?"https://private.invalid/accounts/albert?q=SECRET":
         "/translate_a/single?q=PRIVATE";
     }
     if (kind==="rate-limit") status=429;
     if (kind==="status-string") status="200";
     const q=new URLSearchParams(o.body||new URL(o.url).search).get("q");
     reply=JSON.stringify([[[kind==="both"?"bad":q.replace(/@@YT(\d+)@@[^@]*/g,"@@YT$1@@ 谷$1")]]]);
   }
   later(()=>{parallel--;cb(null,{status,headers},reply)},kind==="slow" && ai ? 4100 : kind==="asr-partial" && ai ? 3250 : 20);
 }
 js.runInNewContext({$request:{url:requestURL,method:"GET"},$response:{status:opt.httpStatus||200,body:xml,headers:opt.headers},$argument:opt,Date:Clock,
   $persistentStore:{read:k=>{if(opt.brokenStorage) throw Error("read failed");return store.get(k)},write:(v,k)=>{if(opt.brokenStorage || (opt.storageFail && k.includes("outbox"))) throw Error("store failed");store.set(k,v);return true}},
   $httpClient:{post:handle,get:handle},console:{log:x=>logs.push(x)},setTimeout:later,$done:r=>{out.push(r); completedAt=clock}});
 while(events.length) {events.sort((a,b)=>a[0]-b[0]);const [t,f]=events.shift();clock=t;f()}
 assert.equal(out.length,1);
 assert(completedAt<=5500);
 for(const o of requests){
   assert.strictEqual(o["auto-redirect"],false);
   if(o.url.includes("api.deepseek.com")){
     assert.equal(o.url,"https://api.deepseek.com/chat/completions");
     assert.equal(o.headers.Authorization,"Bearer "+secret);
     assert.equal(JSON.parse(o.body).model,opt.model);
     assert(!o.body.includes(secret));
   }else{
     assert(/^https:\/\/translate\.(?:googleapis|google)\.com\//.test(o.url));
     assert(!JSON.stringify(o).includes(secret));
   }
 }
 assert(!JSON.stringify([out,logs,[...store]]).includes(secret));
 const result=out[0].body;
 if(result && !requestURL.includes("kind=asr") && !opt.asrRebuild && !opt.styleDiagnostic)assert.deepEqual(result.match(/<p\b[^>]*>/g),xml.match(/<p\b[^>]*>/g));
 return {result,requests,cloud,peak,completedAt,response:out[0]};
}
const inputs=o=>JSON.parse(JSON.parse(o.body).messages[1].content);
let a=check(cfg);
assert.deepEqual(inputs(a.requests[0]).groups.map(g=>g.length),[2,2,1]);
assert.equal(a.requests.length,1);
assert(a.result.includes('id="5" sz="100" fc="#FFFFFF"')&&a.result.includes('id="6" sz="0" fc="#D3D3D3"'));
assert(a.result.includes('I was&#x000A;</s><s ac="0" p="6">译0&lt;&amp;'));
assert.deepEqual(a.result.match(/译\d/g),["译0","译1","译2","译3","译4"]);
let cached=check({...cfg,size:90,order:"zh-en"},"ok",fixture,true);
assert.equal(cached.requests.length,0);
assert(cached.result.includes('sz="60"')&&cached.result.includes('译0&lt;&amp;&#x000A;</s><s ac="0" p="5">I was'));
assert(!check({...cfg,style:false}).result.includes('id="5"'));
assert.equal(inputs(check({...cfg,context:false}).requests[0]).groups.length,5);
for(const k of ["missing","dup","foreign","echo","timeout","redirect","broken"]){
 const r=check(cfg,k);assert(r.result.includes("谷0"),k);assert.equal(r.requests.length,2);
}
assert.equal(check(cfg,"both").result,undefined);
for(const x of [{base:"http://example.org"},{apiKey:""},{base:"https://example.org@bad.example"}])
 assert(check({...cfg,...x}).result.includes("谷0"));
const g=check({mode:"single"});
assert.equal(new URLSearchParams(g.requests[0].body).get("q"),"@@YT0@@ I was @@YT1@@ going home.\n@@YT2@@ She left @@YT3@@ and came back\n@@YT4@@ later.");
assert.equal(check({mode:"dual"},"ok",fixture,true).requests.length,0);
const long='<timedtext><body>'+Array.from({length:501},(_,i)=>'<p t="'+i*1000+'" d="900">Next.</p>').join("")+'</body></timedtext>';
a=check(cfg,"ok",long);
assert.equal(a.peak,2);assert.equal(a.result.match(/译\d+/g).length,501);
assert.equal(inputs(a.requests[1]).before.length,3);assert.equal(inputs(a.requests[1]).after.length,3);
assert.equal(check({mode:"single"},"ok",long).peak,4);
const plugin=fs.readFileSync("YouTube.plugin","utf8");
assert(plugin.includes('apiKey = input,""') && !plugin.includes(secret));
assert(!plugin.split("\n").find(l=>l.startsWith("request if")).includes("apiKey"));
assert.equal(plugin.match(/^hostname = .*$/gm).join(""),"hostname = www.youtube.com");
const shortHead=check(cfg,"ok",fixture.replace(/<head>.*<\/head>/,"<head/>"));
assert(shortHead.result.includes('<head><pen id="0"'));
check(cfg);
const other=check({...cfg,model:"deepseek-v4-flash"},"ok",fixture,true);
assert.equal(other.requests.length,1);
const mixed=check(cfg,"missing",long);
assert.equal(mixed.result.match(/谷\d+/g).length,501);
console.log("PASS: context, timeline, cache, style, fallback, concurrency, key isolation");

const auto={mode:"dual",autoTranslate:true,style:false};
assert(check(auto,"ok",body).result.includes("谷0"));
assert.equal(check({...auto,mode:"observe"},"ok",body).requests.length,0);
assert.equal(check(auto,"ok",body,false,clean.replace("lang=en","lang=zh-Hans")).requests.length,0);
assert.equal(check({...cfg,engine:"ai-strict"},"broken").requests.length,1);
assert.equal(check({...cfg,engine:"ai-strict"},"broken").result,undefined);
const rollup='<timedtext><body><p t="0" d="1200" w="1"><s>Making</s></p>'+
  '<p t="800" d="2400" a="1" w="1"><s>Making things takes time.</s></p></body></timedtext>';
const rollupResult=check({...auto,asrRebuild:true},"ok",rollup,false,clean+"&kind=asr").result;
assert(rollupResult.includes('t="0" d="800"') && rollupResult.includes('t="800" d="2400" w="1"'));
assert(rollupResult.indexOf("Making things takes time.") > rollupResult.indexOf('t="800"'));
const sliding=rollup.replace(">Making<",">I keep making things<").replace(">Making things takes time.<",">making things every day.<");
const slidingResult=check({...auto,asrRebuild:true},"ok",sliding,false,clean+"&kind=asr").result;
assert(slidingResult.includes("I keep making things every day."));
assert.equal(rollupResult.match(/谷/g).length,1);
assert(check({...auto,style:true,styleDiagnostic:true},"ok",fixture).result.includes('fc="#FF0000"'));
const offline=check({...auto,telemetry:true,
  telemetryToken:"a".repeat(64)},"ok",body);
assert(offline.result.includes("谷0") && offline.requests.length===1);
assert.equal(offline.completedAt,20);
console.log("PASS: original track, Chinese bypass, observe, AI Strict, ASR, style diagnostic, telemetry timeout");

const capped=check(cfg,"budget-full");
assert.equal(capped.requests.length,1);
assert(capped.requests[0].url.includes("translate.googleapis.com"));
assert.equal(check({...cfg,engine:"ai-strict"},"budget-full").requests.length,0);
assert.equal(check({...cfg,engine:"ai-strict"},"budget-offline").completedAt,2100);
assert(!check({...cfg,engine:"ai-strict"},"budget-full").result);
assert(a.requests.every(o=>o.insecure===false));

assert(check(auto,"ok",body,false,clean.replace("&format=srv3","")).result.includes("谷0"));
const paragraphProbe=check({...auto, style:true, styleDiagnostic:true},"ok",fixture).result;
assert.match(paragraphProbe, /<p t="0" d="890" w="1" p="5">/);
assert.match(paragraphProbe, /<p t="1000" d="890" w="1" p="6">/);
assert.match(paragraphProbe, /<pen id="6" sz="240" fc="#FF0000"/);
const outboxKey="yt.loon.v3.telemetry.outbox";
const telemetryConfig={telemetry:"true",telemetryToken:" "+"a".repeat(64)+"\n"};
function runCron(online){
  const requests=[],timers=[],results=[];
  js.runInNewContext({$argument:telemetryConfig,$persistentStore:{read:k=>store.get(k),
    write:(v,k)=>{store.set(k,v);return true}},$httpClient:{post:(o,cb)=>{
      requests.push(o);
      assert.equal(o.headers.Authorization,"Bearer "+"a".repeat(64));
      assert(!o.body.includes(secret) && !/SECRET|Hello world|https:/.test(o.body));
      assert(JSON.parse(o.body).every(row=>/^[a-f0-9]{32}$/.test(row.trace)));
      if(online)cb(null,{status:204});
    }},setTimeout:(f,t)=>timers.push([t,f]),$done:x=>results.push(x)});
  timers.forEach(([,f])=>f());
  assert.equal(results.length,1);
  return requests;
}
store.delete(outboxKey);
const paste=check({...auto,...telemetryConfig,cloudTrap:true},"ok",body);
assert.equal(paste.requests.length,1);
assert.equal(paste.cloud.length,0);
assert.equal(paste.completedAt,20);
assert.equal(runCron(false).length,1);
assert.equal(runCron(false).length,1);
assert.equal(runCron(true).length,0);
assert(check({...auto,...telemetryConfig,storageFail:true},"ok",body).result.includes("谷0"));
assert.equal(runCron(true).length,0);
assert(check({...auto,...telemetryConfig},"ok",body).result.includes("谷0"));
assert.equal(runCron(true).length,1);
assert.equal(runCron(true).length,0);
const yuan=check({...cfg,engine:"ai-strict",dailyTokens:0,dailyCny:0.5},"slow");
assert.equal(yuan.requests.length,1);
assert(yuan.result.includes("译0"));
assert.equal(JSON.parse(yuan.requests[0].body).thinking.type,"disabled");
const standardSlow=check(cfg,"slow");
assert(standardSlow.result.includes("谷0"));

assert.equal(check({...cfg,engine:"ai-strict"},"timeout").result,undefined);
assert.equal(check({...cfg,engine:"ai-strict"},"timeout").completedAt,4500);
assert.equal(check(auto,"ok",body.replace("</timedtext>","")).requests.length,0);
assert.equal(check({...auto,httpStatus:502},"ok",body).result,undefined);
const compressed=check({...auto,headers:{"CONTENT-LENGTH":"555","content-Encoding":"gzip","ETag":"old"}},"ok",body);
assert(!Object.keys(compressed.response.headers).some(k=>/^(content-length|etag)$/i.test(k)));
assert.equal(compressed.response.headers["Content-Encoding"],"identity");

const legacyKey="yt.loon.v3.budget.cny";
store.set(legacyKey,JSON.stringify({pilot:500000}));
const paid={...cfg,engine:"ai-strict",keepBudget:true,budgetPlan:"off",dailyTokens:0};
const settled=check(paid,"usage");
assert.equal(settled.requests.length,1);
assert(settled.result.includes("译0"));
assert.equal(JSON.parse(store.get("yt.loon.v3.budget.archive")).pilot,500000);
assert.equal(store.get(legacyKey),null);
const grant=JSON.parse(settled.cloud.find(o=>o.url.endsWith("/reserve")).body);
const receipt=JSON.parse(settled.cloud.find(o=>o.url.endsWith("/settle")).body);
assert.equal(grant.id,receipt.id);
assert.deepEqual([receipt.input,receipt.cached,receipt.output],[100,25,50]);
assert(!JSON.stringify(settled.cloud).includes(secret));
const chargeCacheKey=[...store.keys()].find(k=>k.includes("cache"));
const chargeCache=JSON.parse(store.get(chargeCacheKey));
delete chargeCache.items[1];
store.set(chargeCacheKey,JSON.stringify(chargeCache));
const partial=check(paid,"usage",fixture,true);
assert.deepEqual(inputs(partial.requests[0]).groups.flat().map(r=>r.id),[1]);
check({mode:"dual"},"ok",fixture);
const strictAfterGoogle=check(paid,"usage",fixture,true);
assert.equal(strictAfterGoogle.requests.length,1);
assert(strictAfterGoogle.result.includes("译0") && !strictAfterGoogle.result.includes("谷0"));

const noStore=check({...auto,...telemetryConfig,brokenStorage:true,cloudTrap:true},"ok",body);
assert(noStore.result.includes("谷0"));
assert.equal(noStore.cloud.length,0);
const noBudgetNetwork=check({...cfg,engine:"ai-strict",cloudTrap:true},"ok",body);
assert.equal(noBudgetNetwork.result,undefined);
assert.equal(noBudgetNetwork.requests.length,0);
assert.equal(noBudgetNetwork.completedAt,0);
const invalidInput=check({...auto,...telemetryConfig},"ok","<html>failed</html>");
assert.equal(invalidInput.result,undefined);
assert.equal(invalidInput.cloud.length,0);

const manualJs=new vm.Script(fs.readFileSync("yt-selftest.js","utf8"));
const releaseVersion=fs.readFileSync("VERSION","utf8").trim();
function runSelfTest(grant, apiStatus, collector, bound=true){
  const requests=[],timers=[],done=[];
  store.delete(outboxKey);
  const output=[];
  manualJs.runInNewContext({console:{log:x=>output.push(JSON.parse(x))},$argument:bound?{...cfg,...telemetryConfig}:undefined,$persistentStore:{read:k=>store.get(k),
    write:(v,k)=>{store.set(k,v);return true}},$httpClient:{post:(o,cb)=>{
      requests.push(o);
      if(o.url.endsWith("/reserve"))cb(null,{status:grant},JSON.stringify({remaining_microcny:990000,reserved_microcny:10000}));
      if(o.url.endsWith("/settle"))cb(null,{status:200},'{"remaining_microcny":999990,"cost_microcny":10}');
      if(o.url.endsWith("/chat/completions"))cb(null,{status:String(apiStatus)},JSON.stringify({
        model:"deepseek-v4.1-flash-1214",usage:{prompt_tokens:60,completion_tokens:12,prompt_cache_hit_tokens:0},
        choices:[{finish_reason:"stop",message:{content:'{"translations":[{"id":0,"text":"早班列车准时到站。"}]}'}}]
      }));
      if (o.url.endsWith("/events") && collector) cb(null,{status:collector});
    }},setTimeout:(f,t)=>timers.push([t,f]),$done:r=>done.push(r)});
  for(const [,f] of timers)f();
  assert.equal(done.length,1);
  return {requests,result:done[0],output,queue:JSON.parse(store.get(outboxKey)||"[]").flatMap(x=>x.events)};
}
const self=runSelfTest(200,200,204);
assert(self.result.title.includes(releaseVersion) && self.result.content.includes("中文成功"));
const submitted=self.requests.find(x=>x.url.endsWith("/events"));
const observed=JSON.parse(submitted.body);
assert(observed.every(x=>x.selftest) && !submitted.body.includes("早班列车") && !submitted.body.includes(secret));
assert.equal(observed.find(x=>x.stage==="budget").status,200);
assert.equal(observed.find(x=>x.stage==="batch").prompt_tokens,60);
assert.equal(self.queue.length,1);
assert.equal(self.queue[0].stage,"cron_check");
assert.equal(runCron(true).length,1);
const denied=runSelfTest(429,200,204);
assert(denied.result.content.includes("budget_hour"));
assert(!denied.requests.some(x=>x.url.endsWith("/chat/completions")));
const badKey=runSelfTest(200,401,204);
assert(badKey.result.content.includes("DeepSeek 401") && !badKey.result.content.includes("中文成功"));
const noCollector=runSelfTest(200,200,0);
assert(noCollector.result.content.includes("中文成功") && noCollector.result.content.includes("未确认"));
assert(noCollector.queue.some(x=>x.stage==="selftest"));

assert.equal(self.output[0].phase,"start");
assert.equal(self.output[1].api_status,200);
assert.equal(self.output[1].budget_status,200);
assert.equal(self.output[1].chinese,true);
assert.equal(runSelfTest(200,200,204,false).output[1].reason,"config");
const recovered=check({...auto,...telemetryConfig},"post-denied",body);
assert(recovered.result.includes("谷0"));
assert.equal(recovered.requests.length,2);
assert.equal(recovered.cloud.length,0);
const limited=check(auto,"rate-limit",body);
assert.equal(limited.requests.length,1);
assert.equal(limited.result,undefined);
assert(check(auto,"status-string",body).result.includes("谷0"));

const redirectsKey="yt.loon.v3.telemetry.outbox";
for(const kind of ["google-redirect","google-sorry","google-alien"]){
 store.delete(redirectsKey);
 const r=check({...auto,...telemetryConfig},kind,body);
 const rows=JSON.parse(store.get(redirectsKey)).flatMap(x=>x.events);
 const first=rows.find(x=>x.stage==="batch");
 assert.equal(first.status,302);
 assert.equal(first.method,"post");
 assert(!JSON.stringify(rows).match(/PRIVATE|SECRET|private.invalid|albert/));
 if(kind==="google-sorry"){
   assert.equal(first.redirect_kind,"verification");
   assert.equal(first.redirect_path,"/sorry/index");
   assert.equal(r.requests.length,1);
   assert.equal(r.result,undefined);
 }else{
   assert.equal(r.requests.length,2);
   assert(r.requests[1].url.startsWith("https://translate.googleapis.com/translate_a/single?"));
   assert(!r.requests[1].body);
   assert(r.result.includes("谷0"));
   assert.equal(first.redirect_kind,kind==="google-alien"?"other":"translation");
 }
}

const automatic=check(auto,"ok",rollup,false,clean+"&kind=asr").result;
assert(automatic.includes('t="0" d="800"') && automatic.includes("Making things takes time."));
const unmarked='<timedtext><body><p t="0" d="1200" w="2"><s t="0">Morning train</s></p>'+
  '<p t="600" d="900" a="1" w="2"><s t="12">Morning train arrived.</s></p></body></timedtext>';
assert(check({...auto,asrRebuild:true},"ok",unmarked,false,clean).result.includes('t="0" d="600"'));
const longRollup='<timedtext><body>'+Array.from({length:153},(_,i)=>{
  const t=i*2600, name="Train number "+i;
  return '<p t="'+t+'" d="1500" w="1"><s t="0">'+name+'</s></p>'+
    '<p t="'+(t+700)+'" d="1200" w="1"><s t="50">'+name+' arrived.</s></p>';
}).join("")+'</body></timedtext>';
const partialLong=check({...cfg,...telemetryConfig,engine:"ai-strict",autoTranslate:true,asrRebuild:false},
  "asr-partial",longRollup,false,clean+"&kind=asr");
assert(partialLong.result.includes("译"));
assert(partialLong.result.includes("Train number 152 arrived."));
assert(partialLong.requests.every(o=>o.url.includes("deepseek")));
assert.equal(partialLong.peak,3);
assert(partialLong.cloud.filter(o=>o.url.endsWith("/reserve")).length===3);
const hit=check({...cfg,...telemetryConfig,engine:"ai-strict",autoTranslate:true,asrRebuild:false},
  "asr-partial",longRollup,true,clean+"&kind=asr");
assert(!inputs(hit.requests[0]).groups.flat().some(r=>r.text==="Train number 0 arrived."));
