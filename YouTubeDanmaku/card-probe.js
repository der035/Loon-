// AA YouTube Card Probe 0.1.5 — modify an existing native information-card teaser only.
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
 function fieldAt(b,start,end,target,depth=0,path=[]){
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
       const trail=path.concat({id:Math.floor(tag.n/8),lo,hi});
       if(target===lo&&hi-lo>=18&&hi-lo<=180&&b.subarray(lo,hi).every(c=>c>=32&&c<=126))return {lo,hi,path:trail};
       return fieldAt(b,lo,hi,target,depth+1,trail);
     }
     p=hi;
   }
   return null;
 }
 // Only field numbers, wire types, lengths and bounded scalar values near the
 // confirmed card text; no raw protobuf, string values, tracking or account data.
 function shape(b,lo,hi,depth=0){
   if(hi-lo>4096||depth>2)return null;
   let p=lo,fields=[];
   while(p<hi&&fields.length<48){
     const t=readVar(b,p,hi);if(!t||!Number.isSafeInteger(t.n)||t.n<8||t.n>4294967295)return null;
     p=t.p;const id=Math.floor(t.n/8),w=t.n%8;
     if(w===0){const v=readVar(b,p,hi);if(!v)return null;p=v.p;fields.push(id+':v'+(Number.isSafeInteger(v.n)&&v.n<=120000?'='+v.n:''));}
     else if(w===1||w===5){p+=w===1?8:4;if(p>hi)return null;fields.push(id+':fixed'+(w===1?64:32));}
     else if(w===2){const l=readVar(b,p,hi);if(!l||!Number.isSafeInteger(l.n)||l.n>hi-l.p)return null;p=l.p;const e=p+l.n;
       const nested=l.n>0&&l.n<=96&&depth<2?shape(b,p,e,depth+1):null;
       fields.push(id+':len'+l.n+(nested&&nested.length?'('+nested.join(',')+')':''));
       p=e;
     }else return null;
   }
   return p===hi?fields:null;
 }
 function describePath(b,trail){
   const route=trail.map(x=>x.id).join('/');
   const frames=trail.slice(0,-1).slice(-5).map(x=>{
     const fields=shape(b,x.lo,x.hi);
     return 'F'+x.id+'['+(x.hi-x.lo)+'] '+(fields?fields.join(' '):'structure omitted');
   });
   return 'path='+route+'\n'+frames.join('\n');
 }
 // Parse only the exact card ancestor and its immediate children.
 function directFields(b,lo,hi){
   let p=lo,fields=[];
   while(p<hi&&fields.length<64){
     const t=readVar(b,p,hi);if(!t||!Number.isSafeInteger(t.n)||t.n<8||t.n>4294967295)return null;
     p=t.p;const id=Math.floor(t.n/8),w=t.n%8;
     if(w===0){const v=readVar(b,p,hi);if(!v)return null;fields.push({id,w,lo:p,hi:v.p,value:v.n});p=v.p;}
     else if(w===1||w===5){const e=p+(w===1?8:4);if(e>hi)return null;fields.push({id,w,lo:p,hi:e});p=e;}
     else if(w===2){const l=readVar(b,p,hi);if(!l||!Number.isSafeInteger(l.n)||l.n>hi-l.p)return null;p=l.p;const e=p+l.n;fields.push({id,w,lo:p,hi:e});p=e;}
     else return null;
   }
   return p===hi?fields:null;
 }
 function testDuration(b,out,trail){
   if(trail.slice(-5).map(x=>x.id).join('/')!=='504877364/4/1/1/1')return '时长候选路径变化，未修改';
   const parent=trail[trail.length-4],f=directFields(b,parent.lo,parent.hi);
   const list=f?.filter(x=>x.id===2&&x.w===2);
   if(list?.length!==1)return '时长候选不唯一，未修改';
   const inner=directFields(b,list[0].lo,list[0].hi);
   const start=inner?.filter(x=>x.id===1&&x.w===0),end=inner?.filter(x=>x.id===2&&x.w===0);
   if(start?.length!==1||end?.length!==1||start[0].value!==1||end[0].value!==6001||end[0].hi-end[0].lo!==2)return '时长候选值不匹配，未修改';
   const target=15001;
   out[end[0].lo]=(target&127)|128;out[end[0].lo+1]=target>>>7;
   return '候选时间：6001→15001 ms（待实测确认）';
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
   const duration=testDuration(b,out,field.path);
   const mark=duration.startsWith('候选时间')?'AA CARD 15S':'AA CARD TEST';
   for(let i=field.lo;i<field.hi;i++)out[i]=i-field.lo<mark.length?mark.charCodeAt(i-field.lo):32;
   return {message:'Protobuf：已等长改写 1 个已知测试文本字段；原长度='+b.length+'；'+duration,body:out,diagnostic:describePath(b,field.path)};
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
       message=r.message;if(r.body)out={body:r.body};if(r.diagnostic)console.log('[AA Card Shape] '+r.diagnostic);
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
         $notification.post('AA Card Probe v0.1.5','原生信息卡片诊断',message);
       }
     }catch(_){}
   }catch(_){console.log('[AA Card Probe] error; unchanged');out={};}
   $done(out);
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={probe,binaryProbe};else run();
})();
