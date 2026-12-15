const fs=require("fs"),vm=require("vm"),assert=require("assert");
const js=new vm.Script(fs.readFileSync("yt.js","utf8"));
const url="https://www.youtube.com/api/timedtext?lang=en&signature=SECRET%20%2F&format=srv3&tlang=zh-Hans";
const clean=url.split("&tlang")[0];
const body='<timedtext format="3"><body><p t="123" d="1000"><s>Hello world.</s></p></body></timedtext>';
const store=new Map(),logs=[];
function run(mode,u=url,status,kind="ok"){
 const results=[],timers=[];
 function http(o,cb){
 assert(o.url.startsWith("https://translate.googleapis.com/") && o.url.includes("tl=zh-CN"));
 assert(!JSON.stringify(o).includes("SECRET"));
 assert.equal(o.timeout,4000);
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
for(const l of fs.readFileSync("YouTube.plugin","utf8").split("\n").filter(l=>l.startsWith("http-"))){
 const re=new RegExp(l.split(" ")[1]);assert(re.test(url)&&!re.test(url.replace("timedtext","timedtext2")));assert(l.includes("argument={mode}"));
}
