// AA YouTube Card Probe 0.1.3 — modify an existing native information-card teaser only.
(function(){
 'use strict';
 function probe(obj) {
   if(!obj||obj.playabilityStatus?.status!=='OK')return 'JSON：不是可播放 player 对象';
   const cards=obj.cards?.cardCollectionRenderer?.cards;
   if(!Array.isArray(cards)||!cards.length)return 'JSON：没有现有信息卡片';
   for(const entry of cards){
     const c=entry?.cardRenderer, t=c?.teaser?.simpleCardTeaserRenderer;
     if(!t?.message||!Array.isArray(c.cueRanges)||!c.cueRanges.length)continue;
     const dur=Number(obj.videoDetails?.lengthSeconds);
     if(!Number.isFinite(dur)||dur<12)return '视频过短或时长缺失';
     t.message=typeof t.message.simpleText==='string'?{simpleText:'【AA 浮层测试】'}:{runs:[{text:'【AA 浮层测试】'}]};
     c.cueRanges=[{...c.cueRanges[0],startCardActiveMs:'5000',endCardActiveMs:'10000',teaserDurationMs:'5000'}];
     return 'modified 1 existing card at 5s; total='+cards.length;
   }
   return 'JSON：有 '+cards.length+' 张卡片，但没有兼容提示';
 }
 // Minimal length-preserving protobuf probe. Only the known test video's card text
 // can be changed; no schema guessing, field length changes, or requests to Google.
 function asBytes(v){
   if(v instanceof Uint8Array)return v;
   if(v instanceof ArrayBuffer)return new Uint8Array(v);
   if(ArrayBuffer.isView(v))return new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
   return null;
 }
 function findAll(b,s,limit=3){
   const hits=[];
   for(let i=0;i<=b.length-s.length;i++){
     let j=0;while(j<s.length&&b[i+j]===s.charCodeAt(j))j++;
     if(j===s.length){hits.push(i);if(hits.length>=limit)break;}
   }
   return hits;
 }
 function readVar(b,p,end){
   let n=0,f=1;
   for(let i=0;i<10&&p<end;i++){const c=b[p++];n+=(c&127)*f;if(!(c&128))return {n,p};f*=128;}
   return null;
 }
 function fieldAt(b,start,end,target,depth=0){
   if(depth>32)return null;
   let p=start;
   while(p<end){
     const tag=readVar(b,p,end);if(!tag||!Number.isSafeInteger(tag.n)||tag.n<8||tag.n>4294967295)return null;
     p=tag.p;const wire=tag.n%8;
     if(wire===0){const v=readVar(b,p,end);if(!v)return null;p=v.p;continue;}
     if(wire===1||wire===5){p+=wire===1?8:4;if(p>end)return null;continue;}
     if(wire!==2)return null;
     const len=readVar(b,p,end);if(!len||!Number.isSafeInteger(len.n)||len.n<0||len.n>end-len.p)return null;
     const lo=len.p,hi=lo+len.n;
     if(target>=lo&&target<hi){
       if(target===lo&&hi-lo>=18&&hi-lo<=180&&b.subarray(lo,hi).every(c=>c>=32&&c<=126))return {lo,hi};
       return fieldAt(b,lo,hi,target,depth+1);
     }
     p=hi;
   }
   return null;
 }
 function binaryProbe(input,request){
   const b=asBytes(input),req=asBytes(request);
   if(!b||b.length>5000000)return {message:'Protobuf 正文对象不可读取或过大'};
   const vid='dQw4w9WgXcQ';
   const text='Rick Astley-Are We';
   const candidates=findAll(b,text);
   if(!findAll(b,vid,1).length&&!(req&&findAll(req,vid,1).length))return {message:'Protobuf：未确认测试视频；候选='+candidates.length};
   if(candidates.length!==1)return {message:'Protobuf：卡片文字候选='+candidates.length+'（要求唯一，未修改）'};
   const field=fieldAt(b,0,b.length,candidates[0]);
   if(!field)return {message:'Protobuf：候选存在但不是可确认的完整文本字段，未修改'};
   const out=new Uint8Array(b);
   const mark='AA CARD TEST';
   for(let i=field.lo;i<field.hi;i++)out[i]=i-field.lo<mark.length?mark.charCodeAt(i-field.lo):32;
   return {message:'Protobuf：已等长改写 1 个已知测试文本字段；原长度='+b.length,body:out};
 }
 function run(){
   // Request probe reports only endpoint path; never logs query parameters, headers or body.
   if(typeof $response==='undefined'){
     const path=(String($request.url||'').match(/https:\/\/[^/]+(\/youtubei\/v1\/[A-Za-z0-9_/-]+)/)||[])[1]||'unknown';
     console.log('[AA Card Path] '+path);
     return $done({});
   }
   let message='unrecognized response',out={};
   try{
     const status=Number($response.status??$response.statusCode);
     const mime=String(Object.entries($response.headers||{}).find(([k])=>k.toLowerCase()==='content-type')?.[1]||'unknown').split(';')[0].replace(/[^A-Za-z0-9+._/-]/g,'').slice(0,60);
     const meta='；HTTP='+status+'；MIME='+mime+'；length='+($response.body?.length??0);
     if(status===200&&mime.includes('protobuf')){
       const r=binaryProbe($response.body,$request.body);
       message=r.message;if(r.body)out={body:r.body};
     }else if(status===200&&typeof $response.body==='string'&&$response.body.length<5000000){
       let data;
       try{data=JSON.parse($response.body);}catch(_){}
       if(data){
         // get_watch may wrap a player response; only modify a recognized playable object.
         const obj=data.playerResponse?.playabilityStatus?data.playerResponse:data;
         message=probe(obj);
         if(message.startsWith('modified'))out={body:JSON.stringify(data)};
       }else message='非 JSON；未修改（需确认是否 protobuf）';
     }else message='unsupported status/body: '+status+' / '+typeof $response.body;
     message+=meta;
     console.log('[AA Card Probe] '+message);
     try{
       const k='aa.youtube.card.notice',now=Date.now();
       if(now-Number($persistentStore.read(k)||0)>15000){
         $persistentStore.write(String(now),k);
         $notification.post('AA Card Probe v0.1.3','原生信息卡片诊断',message);
       }
     }catch(_){}
   }catch(_){console.log('[AA Card Probe] error; unchanged');out={};}
   $done(out);
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={probe,binaryProbe};else run();
})();
