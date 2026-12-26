import {NextResponse} from "next/server";import {randomUUID} from "node:crypto";
export function readSession(req:Request){const raw=req.headers.get("cookie")||"";const m=raw.match(/(?:^|;\s*)mi_session=([a-f0-9-]{36})(?:;|$)/i);return{id:m?.[1]||randomUUID(),created:!m};}
export function writeSession<T extends NextResponse>(res:T,id:string,created:boolean){if(created)res.cookies.set("mi_session",id,{httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:60*60*24*180});return res;}
