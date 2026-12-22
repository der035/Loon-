const assert=require('node:assert/strict');
const {videoId,commentsToCues,overlay}=require('./danmaku');
const make=()=>({wireMagic:'pb3',wpWinPositions:[{}, {apPoint:6}],wsWinStyles:[{}],events:[{id:1,tStartMs:0,dDurationMs:15000,wpWinPosId:1},{wWinId:1,tStartMs:1000,dDurationMs:14000,segs:[{utf8:'Original subtitle'}]}]});
const wrap=textOriginal=>({snippet:{topLevelComment:{snippet:{textOriginal}}}});
assert.equal(videoId('https://www.youtube.com/api/timedtext?lang=en&v=abcDEF123_-&fmt=json3'),'abcDEF123_-');
assert.equal(videoId('https://www.youtube.com/api/timedtext?v=invalid'),null);
assert.deepEqual(commentsToCues(['0:05 Wow','1:02:03 Great','No timestamp','0:20 https://spam.example','1:70:02 Invalid','4:99 bad'].map(wrap)),[{ms:5000,text:'Wow'},{ms:3723000,text:'Great'}]);
const doc=make();const original=JSON.stringify(doc.events);
assert.equal(overlay(doc,[{ms:3000,text:'【弹幕测试】one'},{ms:4000,text:'Too close'},{ms:8000,text:'two'},{ms:18000,text:'too late'}]),2);
assert.deepEqual(doc.events.filter(e=>e.id===1||e.wWinId===1),JSON.parse(original));
assert.equal(doc.events.find(e=>e.id===2).wpWinPosId,2);
assert.equal(overlay(doc,[{ms:3000,text:'【弹幕测试】one'}]),0);
assert.equal(overlay({events:[]},[{ms:0,text:'test'}]),0);
assert.equal(overlay(make(),[{ms:15000,text:'past end'}]),0);
console.log('8 assertions passed');
const vm=require('node:vm'), fs=require('node:fs');
const code=fs.readFileSync(__dirname+'/danmaku.js','utf8');
function run({mode='probe',key='',body=JSON.stringify(make()),status=200,apiStatus=200,apiBody='{}',cached=null,testVideo=''}={}) {
  let calls=0, requests=0, output, written;
  vm.runInNewContext(code,{
    $argument:{mode,apiKey:key,testVideo},$request:{url:'https://www.youtube.com/api/timedtext?v=abcDEF123_-&fmt=json3'},
    $response:{status,body},$persistentStore:{read:()=>cached,write:s=>{written=s;}},
    $httpClient:{get:(opts,cb)=>{requests++;assert.equal(opts.headers['x-goog-api-key'],key);assert(!opts.url.includes(key));cb(null,{status:apiStatus},apiBody);}},
    $done:r=>{calls++;output=r;},setTimeout:fn=>fn(),console:{log(){}}
  });
  assert.equal(calls,1);
  return {requests,output,written};
}
assert.equal(JSON.parse(run().output.body).events.length,5);
assert.equal(run({body:'<xml/>'}).output.body,undefined);
assert.equal(run({status:403}).output.body,undefined);
assert.equal(run({testVideo:'otherVideo1'}).output.body,undefined);
assert.equal(run({mode:'comments'}).requests,0);
const real=run({mode:'comments',key:'TEST_KEY',apiBody:JSON.stringify({items:[wrap('0:05 Nice')]})});
assert.equal(real.requests,1);
assert.equal(JSON.parse(real.output.body).events.at(-1).segs[0].utf8,'Nice');
assert(real.written.includes('Nice'));
assert.equal(run({mode:'comments',key:'TEST_KEY',cached:real.written}).requests,0);
assert.equal(run({mode:'comments',key:'TEST_KEY',apiStatus:403}).output.body,undefined);
console.log('Loon runtime mock assertions passed');
assert(JSON.parse(run().output.body).events.some(e=>e.segs?.some(s=>s.utf8==='Original subtitle')));
const {inspectFormat,xmlProbe}=require('./danmaku');
const srv3='<?xml version="1.0"?><timedtext format="3"><body><p t="0" d="5000">One</p><p t="5000" d="5000"><s p="1">Two</s></p><p t="10000" d="5000">Three</p></body></timedtext>';
assert.equal(inspectFormat(srv3),'SRV3');
const x=xmlProbe(srv3,'SRV3',30,4);
assert.equal(x.marked,0);assert.equal(x.top,1);assert.equal(x.motion,120);
assert(x.body.includes('<head><wp id="1"'));assert(x.body.includes('<s p="1">Two</s>'));
assert(x.body.includes('ah="88" av="8"'));assert(x.body.includes('ah="12" av="8"'));
assert(x.body.indexOf('t="3000"')<x.body.indexOf('t="5000"'));
assert.equal(xmlProbe(x.body,'SRV3').top,0);
const srv1='<transcript><text start="0" dur="4">One</text></transcript>';
assert.equal(inspectFormat(srv1),'SRV1');assert.equal(xmlProbe(srv1,'SRV1').body,srv1);
console.log('Independent top/motion probe tests passed');

assert.equal(xmlProbe(srv3,'SRV3',20,4).motion,80);
assert.equal(xmlProbe(srv3,'SRV3',10,4).motion,40);
assert.equal(xmlProbe(srv3,'SRV3',999,4).motion,240);
const moving=Array.from(x.body.matchAll(/<p t="(\d+)" d="(\d+)" wp="\d+">【滚动测试】<\/p>/g),x=>[Number(x[1]),Number(x[2])]);
assert.equal(moving.length,120);assert.equal(moving[0][0],8000);assert.equal(moving.at(-1)[0]+moving.at(-1)[1],12000);
for(let i=1;i<moving.length;i++)assert.equal(moving[i][0],moving[i-1][0]+moving[i-1][1]);
assert(x.body.includes('ah="87.36"'));
console.log('Smooth motion frame timing and adjustable rate passed; added XML chars:',x.body.length-srv3.length);

const smooth=xmlProbe(srv3,'SRV3');
assert.equal(smooth.motion,360);
const smoothFrames=Array.from(smooth.body.matchAll(/<p t="(\d+)" d="(\d+)" wp="\d+">【滚动测试】<\/p>/g),x=>[Number(x[1]),Number(x[2])]);
assert.equal(smoothFrames.length,360);
assert.equal(smoothFrames[0][0],8000);
assert.equal(smoothFrames.at(-1)[0]+smoothFrames.at(-1)[1],14000);
assert(smoothFrames.every(x=>x[1]===16||x[1]===17));
console.log('60fps / 6 sec, 360 frames, extra XML chars:',smooth.body.length-srv3.length);
