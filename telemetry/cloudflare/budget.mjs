const HOUR = 3600000;
const CAP = 1000000;
const FLASH = new Set(["deepseek-flash", "deepseek-v4-flash"]);
const count = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;

// Yuan per million tokens numerically equals micro-yuan per token.
// Reserve all input as uncached, at the published peak price.
export function price(input, cached, output) {
  return Math.ceil((input-cached)*2 + cached*0.04 + output*8);
}

const holidays = {
  2026: [["01-01","01-03"],["02-15","02-23"],["04-04","04-06"],["05-01","05-05"],
    ["06-19","06-21"],["09-25","09-27"],["10-01","10-07"]],
  2027: [["01-01","01-03"],["02-05","02-13"],["04-03","04-05"],["05-01","05-05"],
    ["06-09","06-09"],["09-15","09-15"],["10-01","10-07"]],
};

export function billedPrice(input,cached,output,time) {
  const local = new Date(time+8*3600000);
  const year = local.getUTCFullYear(), day=local.getUTCDay(), hour=local.getUTCHours();
  const date=local.toISOString().slice(5,10);
  const holiday=holidays[year]?.some(([from,to])=>from<=date && date<=to);
  const peak=(day>=1 && day<=5 && !holiday) && ((hour>=9&&hour<12)||(hour>=14&&hour<18));
  // Unpublished holiday schedules default to normal weekday pricing.
  return peak ? price(input,cached,output) : Math.ceil(((input-cached)*2+cached*0.04+output*8)/2);
}

export class HourBudget {
  constructor(ctx) {
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS charge (
      id TEXT PRIMARY KEY, reserved_at INTEGER NOT NULL, cost INTEGER NOT NULL, settled INTEGER DEFAULT 0
    )`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS charge_time ON charge(reserved_at)");
    // Existing unsettled charges have no trustworthy last consumption time.
    if (!this.sql.exec("PRAGMA table_info(charge)").toArray().some(c=>c.name==="settled_at")) {
      this.sql.exec("ALTER TABLE charge ADD COLUMN settled_at INTEGER");
      this.sql.exec("UPDATE charge SET settled_at=? WHERE settled=1",Date.now());
    }
    this.sql.exec("CREATE TABLE IF NOT EXISTS admission (singleton INTEGER PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS settled_time ON charge(settled_at)");
  }

  async fetch(request) {
    let value;
    try { value = await request.json(); } catch { return new Response(null,{status:400}); }
    const route = new URL(request.url).pathname.split("/").pop();
    if(route==="status"){
      const now=Date.now();
      return this.storage.transactionSync(()=>{
        const row=this.sql.exec("SELECT COALESCE(SUM(cost),0) AS used FROM charge WHERE reserved_at>?",now-HOUR).one();
        const pending=this.sql.exec("SELECT COUNT(*) AS n FROM charge WHERE settled_at IS NULL").one().n;
        return Response.json({protocol:2,remaining_microcny:Math.max(0,CAP-row.used),pending_count:pending},{headers:{"Cache-Control":"no-store"}});
      });
    }
    const legacy=route==="reserve"&&value&&value.occupied===undefined&&value.previous===undefined;
    const reserving = route==="reserve" || route==="reserve-group";
    const jobs = route==="reserve-group" ? value?.jobs : [value];
    if (!Array.isArray(jobs) || !jobs.length || jobs.length>4 ||
        jobs.some(job=>!job || !/^[0-9a-f]{32}$/.test(job.id ?? "") || !FLASH.has(job.model) ||
          !count(job.input,reserving?65536:1000000) || !count(job.output,reserving?4096:384000) ||
          (reserving ? job.input===0 || job.output===0 : !count(job.cached,job.input))) ||
        new Set(jobs.map(job=>job.id)).size!==jobs.length)
      return new Response(null,{status:400});
    const {id,cached,input,output}=jobs[0];
    const now = Date.now();
    return this.storage.transactionSync(() => {
      const execute = (query,...args)=>this.sql.exec(query,...args);
      // Attribute charges to the immutable server-side reservation timestamp.
      // Keep old rows and IDs permanently for reconciliation and replay protection.
      const remaining = () => Math.max(0,CAP-execute(
        "SELECT COALESCE(SUM(cost),0) AS used FROM charge WHERE reserved_at>?",now-HOUR).one().used);
      const lookup = key => execute("SELECT reserved_at,settled,cost FROM charge WHERE id=?",key).toArray()[0];
      const respond = (status,extra={}) => Response.json({remaining_microcny:remaining(),...extra},
        {status,headers:{"Cache-Control":"no-store"}});
      if (reserving) {
        if (jobs.some(job=>lookup(job.id))) return respond(409);
        // One shared admission per DO, with no content, track key or client identity.
        // The prior grant ID becomes a one-use handoff only AFTER client completion.
        const gate=execute("SELECT owner,expires FROM admission WHERE singleton=1").toArray()[0];
        if (!legacy && (!count(value.occupied,256) || !(value.previous==="" || /^[0-9a-f]{32}$/.test(value.previous))))
          return respond(400);
        if (gate && gate.expires>now && (legacy ? !gate.owner.startsWith("legacy:") : gate.owner!==value.previous)) return respond(409);
        const outstanding=execute("SELECT COUNT(*) AS n FROM charge WHERE settled_at IS NULL AND reserved_at>?",now-HOUR).one().n;
        if (Math.max(legacy?0:value.occupied,outstanding)+jobs.length>256) return respond(409);
        const reserved=jobs.map(job=>({id:job.id,cost:price(job.input,0,job.output)}));
        const total=reserved.reduce((sum,job)=>sum+job.cost,0);
        if (total>remaining()) return respond(429);
        for (const job of reserved)
          execute("INSERT INTO charge(id,reserved_at,cost) VALUES(?,?,?)",job.id,now,job.cost);
        // 8s covers one 5.5s caption runtime or 7s manual check.
        // The SQLite transaction also fences stale handoffs.
        execute("INSERT OR REPLACE INTO admission(singleton,owner,expires) VALUES(1,?,?)",legacy?"legacy:"+id:id,now+8000);
        return respond(200,{owner:id,reserved_microcny:total,reserved_ids:reserved.map(job=>job.id)});
      }
      const row=lookup(id);
      if (!row) return respond(404);
      // Neither an empty receipt nor one outside the reserved envelope
      // can be used to release pending liability. Never release on timeout.
      if (!row.settled && (!input || price(input,cached,output)>row.cost))
        return respond(409);
      // Use peak prices for delayed receipts whose tariff window is ambiguous.
      const settled = row.settled ? row.cost : now-row.reserved_at>5500 ?
        price(input,cached,output) : Math.max(billedPrice(input,cached,output,row.reserved_at),
          billedPrice(input,cached,output,now));
      if (!row.settled) execute("UPDATE charge SET cost=?,settled=1,settled_at=? WHERE id=?",settled,now,id);
      return respond(200,{settled_id:id,cost_microcny:settled});
    });
  }
}
