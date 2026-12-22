// AA YouTube Danmaku 0.1.1 — experimental JSON3 caption overlay
(function () {
  'use strict';
  const TAG = '[AA Danmaku] ';
  const CACHE = 'aa.youtube.danmaku.v1';
  const MARK = '【弹幕测试】';
  function videoId(url) {
    const m = String(url).match(/[?&]v=([A-Za-z0-9_-]{11})(?=&|$)/);
    return m ? m[1] : null;
  }
  function captionEnd(events) {
    return events.reduce((max,e)=>Array.isArray(e.segs) && Number.isFinite(e.tStartMs)
      ? Math.max(max,e.tStartMs + (Number.isFinite(e.dDurationMs) ? Math.max(0,e.dDurationMs) : 0)) : max,0);
  }
  function commentsToCues(items) {
    const out = [];
    for (const item of items || []) {
      const s = item?.snippet?.topLevelComment?.snippet;
      if (!s || typeof s.textOriginal !== 'string') continue;
      const raw = s.textOriginal.trim();
      // Require an explicit leading timestamp; never guess timing from publication time.
      const m = raw.match(/^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)(?!\d)\s*[-—:：]?\s*([^\r\n]+)/u);
      if (!m || (m[1] && Number(m[2]) >= 60)) continue;
      const ms = ((Number(m[1]||0)*60 + Number(m[2]))*60 + Number(m[3]))*1000;
      const str = m[4].replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim();
      if (!str || /https?:\/\/|www\./i.test(str)) continue;
      out.push({ms,text:Array.from(str).slice(0,48).join('')});
    }
    return out;
  }
  function overlay(doc,cues) {
    if (!doc || doc.wireMagic !== 'pb3' || !Array.isArray(doc.events)) return 0;
    const end = captionEnd(doc.events);
    if (end < 1000) return 0;
    if (doc.events.some(e=>e.segs?.some(s=>String(s.utf8).startsWith(MARK)))) return 0;
    let last=-Infinity;
    const seen=new Set();
    const selected=cues.filter(c=>Number.isFinite(c.ms)&& c.ms>=0 && c.ms+1000<=end && typeof c.text==='string' && c.text.trim())
      .sort((a,b)=>a.ms-b.ms).filter(c=>{
        if (c.ms-last<4000 || seen.has(c.text)) return false;
        last=c.ms; seen.add(c.text); return true;
      }).slice(0,60);
    if (!selected.length) return 0;
    // Preserve all existing window definitions, events, and styling.
    for (const name of ['wpWinPositions','wsWinStyles']) {
      if (!Array.isArray(doc[name])) doc[name]=[{}];
      if (!doc[name].length) doc[name].push({});
    }
    const ids = new Set(doc.events.flatMap(e=>[e.id,e.wWinId]).filter(Number.isInteger));
    let id=1; while(ids.has(id)) id++;
    const pos=doc.wpWinPositions.push({apPoint:1,ahHorPos:50,avVerPos:8,rcRows:2,ccCols:40})-1;
    const style=doc.wsWinStyles.push({mhModeHint:0,juJustifCode:2})-1;
    doc.events.push({tStartMs:0,dDurationMs:end,id,wpWinPosId:pos,wsWinStyleId:style});
    for(const c of selected) doc.events.push({tStartMs:c.ms,dDurationMs:Math.min(3000,end-c.ms),wWinId:id,segs:[{utf8:c.text}]});
    // Stable time ordering; independent windows may overlap.
    doc.events.sort((a,b)=>(a.tStartMs||0)-(b.tStartMs||0));
    return selected.length;
  }
  function run() {
    let finished=false;
    const done=(result={})=>{if(!finished){finished=true;$done(result);}};
    const log=s=>console.log(TAG+s);
    let probe=true;
    const report=(s)=>{
      log(s);
      if(!probe || typeof $notification==='undefined')return;
      try{
        const k='aa.youtube.danmaku.probe_notice';
        const now=Date.now();
        const old=Number($persistentStore.read(k)||0);
        if(old && now-old<15000)return;
        $persistentStore.write(String(now),k);
        $notification.post('AA Danmaku 0.1.1','字幕诊断',s);
      }catch(_){}
    };
    try {
      const args=typeof $argument==='object' && $argument ? $argument : {};
      probe=args.mode!=='comments';
      const vid=videoId($request.url);
      const fmt=(String($request.url).match(/[?&]fmt=([A-Za-z0-9_-]{1,20})(?:&|$)/)||[])[1]||'未声明';
      const status=Number($response.status??$response.statusCode);
      const meta='fmt='+fmt+'; HTTP='+status+'; body='+typeof $response.body;
      if (!vid || (args.testVideo && args.testVideo.trim()!==vid)) {report('跳过：视频ID缺失或筛选不匹配；'+meta);return done();}
      if (status!==200 || typeof $response.body!=='string' || $response.body.length>4000000) {report('跳过：响应状态或正文不支持；'+meta);return done();}
      let doc;
      try {doc=JSON.parse($response.body);} catch (_) {report('跳过：非 JSON3 格式；'+meta);return done();}
      if(doc.wireMagic!=='pb3'||!Array.isArray(doc.events)){report('跳过：JSON 不是 JSON3 字幕；'+meta);return done();}
      function apply(cues) {
        try {const n=overlay(doc,cues); log('injected '+n+' cues');return done(n?{body:JSON.stringify(doc)}:{});}
        catch(_){log('overlay failed; original preserved');return done();}
      }
      if(probe){
        const n=overlay(doc,[{ms:3000,text:MARK+'顶部显示验证'},{ms:8000,text:MARK+'原字幕应同时保留'}]);
        let marked=0;
        // Control test: prepend a clear marker to the first three original subtitle cues.
        for(const e of doc.events){
          if(marked>=3)break;
          const seg=e.segs?.find(x=>typeof x.utf8==='string'&&x.utf8.trim()&&!x.utf8.startsWith(MARK));
          if(seg&&!seg.utf8.includes('【行内测试】')){seg.utf8='【行内测试】'+seg.utf8;marked++;}
        }
        report('JSON3；顶部='+n+'条，行内='+marked+'条；'+meta);
        return done(n||marked?{body:JSON.stringify(doc)}:{});
      }
      const key=String(args.apiKey||'').trim();
      if(!key){log('comments mode requires your Google API key');return done();}
      let cache=[];
      try {cache=JSON.parse($persistentStore.read(CACHE)||'[]');if(!Array.isArray(cache))cache=[];}catch(_){cache=[];}
      const now=Date.now();
      const hit=cache.find(x=>x.vid===vid && x.until>now && Array.isArray(x.cues));
      if(hit)return apply(hit.cues);
      function remember(cues,ttl) {
        try {$persistentStore.write(JSON.stringify([{vid,until:now+ttl,cues},...cache.filter(x=>x.vid!==vid && x.until>now)].slice(0,8)),CACHE);}catch(_){}
      }
      const url='https://youtube.googleapis.com/youtube/v3/commentThreads?part=snippet&textFormat=plainText&maxResults=100&order=relevance&videoId='+vid;
      $httpClient.get({url,timeout:3500,headers:{'x-goog-api-key':key},'auto-cookie':false,'auto-redirect':false},(err,res,body)=>{
        if(finished)return;
        try {
          if(err||Number(res?.status??res?.statusCode)!==200){log('comment request failed; original preserved');remember([],60000);return done();}
          const data=JSON.parse(body);
          if(!Array.isArray(data.items)){return done();}
          const cues=commentsToCues(data.items);
          remember(cues,600000);
          return apply(cues);
        }catch(_){log('comment parse failed');return done();}
      });
      setTimeout(()=>{if(!finished){log('request deadline; original preserved');done();}},4200);
    }catch(_){report('脚本异常；已保留原始字幕');return done();}
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={videoId,captionEnd,commentsToCues,overlay};
  else run();
})();
