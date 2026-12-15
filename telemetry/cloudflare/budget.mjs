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
  }

  async fetch(request) {
    let value;
    try { value = await request.json(); } catch { return new Response(null,{status:400}); }
    if (!value || !/^[0-9a-f]{32}$/.test(value.id ?? "") || !FLASH.has(value.model))
      return new Response(null,{status:400});
    const {id, input, cached, output} = value;
    const reserve = new URL(request.url).pathname.endsWith("/reserve");
    if (!count(input,reserve?65536:1000000) || !count(output,reserve?4096:384000) ||
        (reserve ? input===0 || output===0 : !count(cached,input)))
      return new Response(null,{status:400});
    const now = Date.now();
    return this.storage.transactionSync(() => {
      const execute = (query,...args)=>this.sql.exec(query,...args);
      execute("DELETE FROM charge WHERE reserved_at<=?",now-2*HOUR);
      const remaining = () => Math.max(0,CAP-execute(
        "SELECT COALESCE(SUM(cost),0) AS used FROM charge WHERE reserved_at>?",now-HOUR).one().used);
      const row=execute("SELECT reserved_at,settled,cost FROM charge WHERE id=?",id).toArray()[0];
      const respond = (status,extra={}) => Response.json({remaining_microcny:remaining(),...extra},
        {status,headers:{"Cache-Control":"no-store"}});
      if (reserve) {
        // An existing reservation never authorizes another provider request.
        if (row) return respond(409);
        const cost=price(input,0,output);
        if (cost>remaining()) return respond(429);
        execute("INSERT INTO charge(id,reserved_at,cost) VALUES(?,?,?)",id,now,cost);
        return respond(200,{reserved_microcny:cost});
      }
      if (!row) return respond(404);
      const settled = row.settled ? row.cost : Math.max(...[row.reserved_at,row.reserved_at+5500]
        .map(t=>billedPrice(input,cached,output,t)));
      if (!row.settled) execute("UPDATE charge SET cost=?,settled=1 WHERE id=?",settled,id);
      return respond(200,{cost_microcny:settled});
    });
  }
}
