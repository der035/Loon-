// AA YouTube Card Probe 0.1 — modify an existing native information-card teaser only.
(function(){
 'use strict';
 function probe(obj) {
   if(!obj||obj.playabilityStatus?.status!=='OK')return 'no playable player object';
   const cards=obj.cards?.cardCollectionRenderer?.cards;
   if(!Array.isArray(cards)||!cards.length)return 'no existing information card';
   for(const entry of cards){
     const c=entry?.cardRenderer, t=c?.teaser?.simpleCardTeaserRenderer;
     if(!t?.message||!Array.isArray(c.cueRanges)||!c.cueRanges.length)continue;
     const dur=Number(obj.videoDetails?.lengthSeconds);
     if(!Number.isFinite(dur)||dur<12)return 'video too short or duration absent';
     t.message=typeof t.message.simpleText==='string'?{simpleText:'【AA 浮层测试】'}:{runs:[{text:'【AA 浮层测试】'}]};
     c.cueRanges=[{...c.cueRanges[0],startCardActiveMs:'5000',endCardActiveMs:'10000',teaserDurationMs:'5000'}];
     return 'modified 1 existing card at 5s';
   }
   return 'no compatible teaser';
 }
 function run(){
   let message='unrecognized response',out={};
   try{
     const status=Number($response.status??$response.statusCode);
     if(status===200&&typeof $response.body==='string'&&$response.body.length<5000000){
       let data;
       try{data=JSON.parse($response.body);}catch(_){}
       if(data){
         message=probe(data);
         if(message.startsWith('modified'))out={body:JSON.stringify(data)};
       }else message='not JSON; likely binary protobuf (not rewritten)';
     }else message='unsupported status/body: '+status+' / '+typeof $response.body;
     console.log('[AA Card Probe] '+message);
     try{
       const k='aa.youtube.card.notice',now=Date.now();
       if(now-Number($persistentStore.read(k)||0)>15000){
         $persistentStore.write(String(now),k);
         $notification.post('AA Card Probe','原生信息卡片诊断',message);
       }
     }catch(_){}
   }catch(_){console.log('[AA Card Probe] error; unchanged');out={};}
   $done(out);
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={probe};else run();
})();
