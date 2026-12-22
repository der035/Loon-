// AA YouTube Card Probe 0.1.7 — modify an existing native information-card teaser only.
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
     const begin=p;
     const tag=readVar(b,p,end);if(!tag||!Number.isSafeInteger(tag.n)||tag.n<8||tag.n>4294967295)return null;
     p=tag.p;const wire=tag.n%8;
     if(wire===0){const v=readVar(b,p,end);if(!v)return null;p=v.p;continue;}
     if(wire===1||wire===5){p+=wire===1?8:4;if(p>end)return null;continue;}
     if(wire!==2)return null;
     const len=readVar(b,p,end);if(!len||!Number.isSafeInteger(len.n)||len.n<0||len.n>end-len.p)return null;
     const lo=len.p,hi=lo+len.n;
     if(target>=lo&&target<hi){
       const trail=path.concat({id:Math.floor(tag.n/8),begin,keyEnd:tag.p,lo,hi});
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
     const begin=p;
     const t=readVar(b,p,hi);if(!t||!Number.isSafeInteger(t.n)||t.n<8||t.n>4294967295)return null;
     p=t.p;const id=Math.floor(t.n/8),w=t.n%8;
     if(w===0){const v=readVar(b,p,hi);if(!v)return null;fields.push({id,w,begin,keyEnd:t.p,lo:p,hi:v.p,value:v.n});p=v.p;}
     else if(w===1||w===5){const e=p+(w===1?8:4);if(e>hi)return null;fields.push({id,w,begin,keyEnd:t.p,lo:p,hi:e});p=e;}
     else if(w===2){const l=readVar(b,p,hi);if(!l||!Number.isSafeInteger(l.n)||l.n>hi-l.p)return null;p=l.p;const e=p+l.n;fields.push({id,w,begin,keyEnd:t.p,lo:p,hi:e});p=e;}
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
 // Preserve unknown fields byte-for-byte, re-encoding only lengths of changed ancestors.
 function join(...parts){
   const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;
   for(const p of parts){out.set(p,i);i+=p.length;}return out;
 }
 function varBytes(n){
   const a=[];do{const x=n%128;n=Math.floor(n/128);a.push(x+(n?128:0));}while(n);return Uint8Array.from(a);
 }
 function repack(b,f,payload){return join(b.subarray(f.begin,f.keyEnd),varBytes(payload.length),payload);}
 function editInside(b,parent,changes){
   let pos=parent.lo;const p=[];
   for(const c of changes.sort((a,b)=>a.f.begin-b.f.begin)){
     if(c.f.begin<pos||c.f.hi>parent.hi)throw Error('invalid edit');
     p.push(b.subarray(pos,c.f.begin),c.bytes);pos=c.f.hi;
   }
   return join(...p,b.subarray(pos,parent.hi));
 }
 function singleField(fields,id,w){const a=fields?.filter(x=>x.id===id&&x.w===w);return a?.length===1?a[0]:null;}
 function testCardLayout(b,out,trail,mode){
   const unchanged={body:out,message:'头像/多卡片未改写：结构不匹配'};
   if(trail.slice(-5).map(x=>x.id).join('/')!=='504877364/4/1/1/1')return unchanged;
   const root=trail[trail.length-5],card=trail[trail.length-4],info=trail[trail.length-3];
   const rootFields=directFields(b,root.lo,root.hi),cardFields=directFields(b,card.lo,card.hi),infoFields=directFields(b,info.lo,info.hi);
   if(singleField(rootFields,4,2)?.lo!==card.lo||singleField(cardFields,1,2)?.lo!==info.lo||!infoFields)return unchanged;
   const avatar=singleField(infoFields,2,2);
   const hosts=['https://yt3.ggpht.com','https://yt3.googleusercontent.com','https://yt3.googleusercontent.com/','https://yt3.ggpht.com/'];
   const hasAvatar=avatar&&hosts.some(h=>findAll(b.subarray(avatar.lo,avatar.hi),h,1).length);
   if(!hasAvatar)return {body:out,message:'头像字段候选 F2 未检测到已知频道头像域名，未删除'};
   const leaf=trail.at(-1);
   const changeText=(src,mark)=>{const cp=new Uint8Array(src);for(let i=leaf.lo;i<leaf.hi;i++)cp[i]=i-leaf.lo<mark.length?mark.charCodeAt(i-leaf.lo):32;return cp;};
   function build(label,range){
     const src=changeText(out,label);
     const infoPayload=editInside(src,info,[{f:avatar,bytes:new Uint8Array(0)}]);
     const edits=[{f:info,bytes:repack(src,info,infoPayload)}];
     if(range){
       const timing=singleField(cardFields,2,2),inner=timing&&directFields(b,timing.lo,timing.hi);
       const st=singleField(inner,1,0),en=singleField(inner,2,0);
       if(!st||!en||st.value!==1||en.value!==6001)throw Error('timing differs');
       const scalar=(f,n)=>join(b.subarray(f.begin,f.keyEnd),varBytes(n));
       const tp=editInside(src,timing,[{f:st,bytes:scalar(st,range[0])},{f:en,bytes:scalar(en,range[1])}]);
       edits.push({f:timing,bytes:repack(src,timing,tp)});
     }
     return repack(src,card,editInside(src,card,edits));
   }
   try{
     const first=build(mode==='two'?'AA CARD ONE':'AA NO AVATAR',mode==='two'?[1,8001]:null);
     const replacement=mode==='two'?join(first,build('AA CARD TWO',[3001,12001])):first;
     let changed=editInside(out,root,[{f:card,bytes:replacement}]);
     // Replace the root message, then rebuild each verified enclosing length.
     for(let i=trail.length-5;i>=0;i--){
       const child=trail[i],parent=i?trail[i-1]:{lo:0,hi:out.length};
       changed=editInside(out,parent,[{f:child,bytes:repack(out,child,changed)}]);
     }
     if(changed.length>5000000)return unchanged;
     return {body:changed,message:mode==='two'?'已移除头像候选；双卡片实验 ONE=0–8s、TWO=3–12s（是否支持同时显示待验）':'已移除经域名核对的头像候选字段 F2（待实测）'};
   }catch(_){return {body:out,message:'头像/多卡片重建失败，保留仅文字/时长改写'};}
 }
 function binaryProbe(input,request,mode="baseline"){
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
   const layout=!['avatar','two'].includes(mode)?{body:out,message:'仅文字/时长基准测试'}:testCardLayout(b,out,field.path,mode==='two'?'two':'avatar');
   return {message:'Protobuf：已改写测试卡片；原长度='+b.length+'；新长度='+layout.body.length+'；'+(layout.message.includes('双卡片实验')?'单卡时长实验已被双卡时间区间替代':duration)+'；'+layout.message,body:layout.body,diagnostic:describePath(b,field.path)};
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
       const r=binaryProbe($response.body,$request.body,typeof $argument==="object"&&$argument?$argument.layoutExperiment:"baseline");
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
         $notification.post('AA Card Probe v0.1.7','原生信息卡片诊断',message);
       }
     }catch(_){}
   }catch(_){console.log('[AA Card Probe] error; unchanged');out={};}
   $done(out);
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={probe,binaryProbe};else run();
})();
