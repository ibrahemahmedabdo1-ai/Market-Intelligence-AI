import {NextResponse} from "next/server";
import {Pool} from "pg";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const g=globalThis as typeof globalThis&{goldPool?:Pool};
function pool(){if(!process.env.DATABASE_URL)throw new Error("DATABASE_URL missing");return g.goldPool??(g.goldPool=new Pool({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000}));}
const SOURCE="Gramaty Egypt Gold API";
const URL="https://api.gramaty.app/v1/latest.json";
export async function GET(){
 try{
  const response=await fetch(URL,{cache:"no-store",headers:{"user-agent":"Market-Intelligence-AI/1.0 (gold price attribution: gramaty.app)"},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error("Gold source HTTP "+response.status);
  const raw=await response.json();
  if(raw.currency!=="EGP"||raw.unit!=="gram"||!raw.prices||!raw.checked_at)throw new Error("Gold source returned an unexpected schema");
  const quoteTime=new Date(raw.checked_at);
  if(!Number.isFinite(quoteTime.getTime()))throw new Error("Gold source timestamp is invalid");
  const prices:Record<string,{buy:number;sell:number}>={};
  for(const karat of ["14","18","21","22","24"]){
   const item=raw.prices[karat],buy=Number(item?.buy),sell=Number(item?.sell);
   if(!Number.isFinite(buy)||!Number.isFinite(sell)||buy<=0||sell<=0)throw new Error("Gold source is missing karat "+karat);
   prices[karat]={buy,sell};
  }
  const pound=raw.prices.gold_pound;
  if(!Number.isFinite(Number(pound?.buy))||!Number.isFinite(Number(pound?.sell)))throw new Error("Gold pound quote is missing");
  const now=Date.now(),ageMs=now-quoteTime.getTime(),fresh=ageMs>=-300000&&ageMs<=10*60*1000;
  let persistence="SAVED",historyRows:any[]=[];
  try{
   await pool().query("INSERT INTO egypt_gold_quotes(source,quote_time,currency,prices,raw) VALUES($1,$2,'EGP',$3::jsonb,$4::jsonb) ON CONFLICT(source,quote_time) DO UPDATE SET prices=EXCLUDED.prices,raw=EXCLUDED.raw",[SOURCE,quoteTime.toISOString(),JSON.stringify({...prices,gold_pound:{buy:Number(pound.buy),sell:Number(pound.sell)}}),JSON.stringify(raw)]);
   const history=await pool().query("SELECT quote_time,prices FROM egypt_gold_quotes WHERE source=$1 ORDER BY quote_time DESC LIMIT 30",[SOURCE]);
   historyRows=history.rows;
  }catch(e){persistence="UNAVAILABLE";console.error("Egypt gold history persistence failed",e instanceof Error?e.message:"unknown");}
  return NextResponse.json({ok:true,source:SOURCE,sourceUrl:"https://gramaty.app/prices",license:"CC BY 4.0",licenseUrl:"https://creativecommons.org/licenses/by/4.0/",attribution:raw.attribution?.text_en||"Source: Gramaty (gramaty.app)",currency:"EGP",unit:"gram",dateCairo:raw.date_cairo,quoteTime:quoteTime.toISOString(),priceChangedAt:raw.price_changed_at||null,fresh,status:fresh?"LIVE":"STALE",prices:{...prices,gold_pound:{buy:Number(pound.buy),sell:Number(pound.sell),grams21k:Number(pound.grams_21k)||8}},definitions:raw.definitions||null,history:historyRows.map(x=>({time:x.quote_time,prices:x.prices})),persistence,methodology:"Indicative raw-gold market prices before workmanship, tax and shop-specific premiums. Not a guaranteed dealer quote.",checkedAt:new Date().toISOString()},{headers:{"cache-control":"no-store"}});
 }catch(e){
  console.error("Egypt gold feed unavailable",e instanceof Error?e.message:"unknown");
  try{
   const cached=await pool().query("SELECT quote_time,prices,raw FROM egypt_gold_quotes WHERE source=$1 ORDER BY quote_time DESC LIMIT 1",[SOURCE]);
   if(cached.rowCount){
    const row=cached.rows[0],raw=row.raw||{},prices=row.prices||{};
    return NextResponse.json({ok:true,source:SOURCE,sourceUrl:"https://gramaty.app/prices",license:"CC BY 4.0",licenseUrl:"https://creativecommons.org/licenses/by/4.0/",attribution:raw.attribution?.text_en||"Source: Gramaty (gramaty.app)",currency:"EGP",unit:"gram",dateCairo:raw.date_cairo,quoteTime:new Date(row.quote_time).toISOString(),priceChangedAt:raw.price_changed_at||null,fresh:false,status:"STALE",prices,definitions:raw.definitions||null,history:[],persistence:"SAVED",methodology:"Cached last published indicative raw-gold prices before workmanship, tax and shop-specific premiums. Not a guaranteed dealer quote.",warning:"Live source unavailable; displaying the last stored quote only.",checkedAt:new Date().toISOString()},{headers:{"cache-control":"no-store"}});
   }
  }catch(cacheError){console.error("Egypt gold cache unavailable",cacheError instanceof Error?cacheError.message:"unknown");}
  return NextResponse.json({ok:false,status:"UNAVAILABLE",error:"Egypt gold source is temporarily unavailable and no cached quote exists",source:SOURCE,checkedAt:new Date().toISOString()},{status:503,headers:{"cache-control":"no-store"}});
 }
}
