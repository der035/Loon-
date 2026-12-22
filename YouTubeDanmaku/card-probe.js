// AA YouTube Card Probe 0.1.2 — modify an existing native information-card teaser only.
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
     if(status===200&&typeof $response.body==='string'&&$response.body.length<5000000){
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
         $notification.post('AA Card Probe v0.1.2','原生信息卡片诊断',message);
       }
     }catch(_){}
   }catch(_){console.log('[AA Card Probe] error; unchanged');out={};}
   $done(out);
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={probe};else run();
})();
