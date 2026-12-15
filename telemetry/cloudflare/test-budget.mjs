import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { HourBudget, billedPrice } from "./budget.mjs";

const sqlite=new DatabaseSync(":memory:");
const sql={exec(query,...args){
  const stated=sqlite.prepare(query);
  return stated.columns().length ? {
    one:()=>stated.get(...args), toArray:()=>stated.all(...args),
  } : stated.run(...args);
}};
const ledger=new HourBudget({storage:{sql,transactionSync(fn){
  sqlite.exec("BEGIN");
  try { const result=fn(); sqlite.exec("COMMIT"); return result; }
  catch (err) { sqlite.exec("ROLLBACK"); throw err; }
}}});
const clock=Date.now;
let now=Date.parse("2026-12-15T02:30:00Z");
Date.now=()=>now;
const input=65000,output=4000,model="deepseek-flash";
const request=(path,i,fields={})=>ledger.fetch(new Request("https://test/"+path,{
  method:"POST",body:JSON.stringify({id:i.toString(16).padStart(32,"0"),model,input,output,...fields}),
}));
try {
  const grants=await Promise.all(Array.from({length:12},(_,i)=>request("reserve",i)));
  assert.equal(grants.filter(x=>x.status===200).length,6);
  assert.equal(grants.filter(x=>x.status===429).length,6);
  assert.equal((await request("reserve",0)).status,409);
  const settled=await request("settle",0,{input:100,cached:25,output:50});
  assert.equal((await settled.json()).cost_microcny,551);
  const duplicate=await request("settle",0,{input:0,cached:0,output:0});
  assert.equal((await duplicate.json()).cost_microcny,551);
  assert.equal((await request("reserve",12)).status,200);
  now+=3600000;
  assert.equal((await request("reserve",13)).status,200);
  assert.equal((await request("reserve",12)).status,409);
  assert.equal(billedPrice(100,25,50,Date.parse("2027-02-05T02:30:00Z")),276);
  assert.equal(billedPrice(100,25,50,Date.parse("2027-02-04T02:30:00Z")),551);
  console.log("PASS atomic cap, duplicate reserve and settlement, settlement cost, holidays and rolling expiry");
} finally { Date.now=clock; }
