import {Client,StreamableHTTPClientTransport} from "@modelcontextprotocol/client";
import {UnauthorizedError} from "@modelcontextprotocol/client/client/auth";
import type {OAuthClientProvider,OAuthClientInformationContext,OAuthClientMetadata,OAuthDiscoveryState,StoredOAuthClientInformation,StoredOAuthTokens} from "@modelcontextprotocol/client/client/auth";
import {Pool} from "pg";
import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from "node:crypto";
const SERVER_URL="https://mcp.thndr.app/mcp";
const g=globalThis as typeof globalThis&{thndrPool?:Pool};
function db(){if(!process.env.DATABASE_URL)throw new Error("DATABASE_URL missing");return g.thndrPool??(g.thndrPool=new Pool({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000}));}
type Stored={issuer?:string;clientInfo?:StoredOAuthClientInformation;tokens?:StoredOAuthTokens;verifier?:string;discovery?:OAuthDiscoveryState;oauthState?:string;tools?:string[];connectedAt?:string};
function encryptionKey(){const k=Buffer.from(process.env.THNDR_TOKEN_ENCRYPTION_KEY||"","base64");if(k.length!==32)throw new Error("Thndr encryption key is not configured");return k;}
function seal(value:Stored){const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",encryptionKey(),iv);const data=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final()]);return{iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64"),data:data.toString("base64")};}
function unseal(value:any):Stored{const decipher=createDecipheriv("aes-256-gcm",encryptionKey(),Buffer.from(value.iv,"base64"));decipher.setAuthTag(Buffer.from(value.tag,"base64"));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.data,"base64")),decipher.final()]).toString("utf8"));}
export class ThndrOAuthProvider implements OAuthClientProvider{
 readonly redirectUrl:string;
 readonly clientMetadata:OAuthClientMetadata;
 authorizationUrl?:string;
 private stateData:Stored={};
 private loaded=false;
 constructor(private sessionId:string,redirectUrl:string){this.redirectUrl=redirectUrl;this.clientMetadata={client_name:"Market Intelligence AI",client_uri:"https://market-intelligence-ai-otpprovider.vercel.app",redirect_uris:[redirectUrl],application_type:"web",token_endpoint_auth_method:"none"};}
 private async load(){if(this.loaded)return;const r=await db().query("SELECT encrypted_data FROM thndr_oauth_sessions WHERE session_id=$1",[this.sessionId]);if(r.rowCount)this.stateData=unseal(r.rows[0].encrypted_data);this.loaded=true;}
 private async save(){await db().query("INSERT INTO thndr_oauth_sessions(session_id,issuer,encrypted_data,updated_at) VALUES($1,$2,$3::jsonb,now()) ON CONFLICT(session_id) DO UPDATE SET issuer=EXCLUDED.issuer,encrypted_data=EXCLUDED.encrypted_data,updated_at=now()",[this.sessionId,this.stateData.issuer||null,JSON.stringify(seal(this.stateData))]);}
 async clientInformation(ctx?:OAuthClientInformationContext){await this.load();if(ctx?.issuer&&this.stateData.issuer&&ctx.issuer!==this.stateData.issuer)return undefined;return this.stateData.clientInfo;}
 async saveClientInformation(info:StoredOAuthClientInformation,ctx?:OAuthClientInformationContext){await this.load();this.stateData.clientInfo=info;this.stateData.issuer=ctx?.issuer||info.issuer||this.stateData.issuer;await this.save();}
 async tokens(ctx?:OAuthClientInformationContext){await this.load();if(ctx?.issuer&&this.stateData.issuer&&ctx.issuer!==this.stateData.issuer)return undefined;return this.stateData.tokens;}
 async saveTokens(tokens:StoredOAuthTokens,ctx?:OAuthClientInformationContext){await this.load();this.stateData.tokens=tokens;this.stateData.issuer=ctx?.issuer||tokens.issuer||this.stateData.issuer;await this.save();}
 async state(){await this.load();this.stateData.oauthState=randomUUID();await this.save();return this.stateData.oauthState;}
 async saveCodeVerifier(verifier:string){await this.load();this.stateData.verifier=verifier;await this.save();}
 async codeVerifier(){await this.load();if(!this.stateData.verifier)throw new Error("Missing PKCE verifier");return this.stateData.verifier;}
 async saveDiscoveryState(discovery:OAuthDiscoveryState){await this.load();this.stateData.discovery=discovery;await this.save();}
 async discoveryState(){await this.load();return this.stateData.discovery;}
 async redirectToAuthorization(url:URL){this.authorizationUrl=url.toString();}
 async getState(){await this.load();return this.stateData.oauthState;}
 async saveConnectionMeta(tools:string[]){await this.load();this.stateData.tools=tools;this.stateData.connectedAt=new Date().toISOString();await this.save();}
 async getMeta(){await this.load();return{connected:!!this.stateData.tokens,tools:this.stateData.tools||[],connectedAt:this.stateData.connectedAt||null};}
 async disconnect(){await db().query("DELETE FROM thndr_oauth_sessions WHERE session_id=$1",[this.sessionId]);this.stateData={};this.loaded=true;}
}
export function thndrRedirect(origin:string){return new URL("/api/thndr/callback",origin).toString();}
export async function startThndr(sessionId:string,redirectUrl:string){const provider=new ThndrOAuthProvider(sessionId,redirectUrl);const client=new Client({name:"market-intelligence-ai",version:"1.0.0"});const transport=new StreamableHTTPClientTransport(new URL(SERVER_URL),{authProvider:provider});try{await client.connect(transport);const listed=await client.listTools();await provider.saveConnectionMeta(listed.tools.map(t=>t.name));await client.close();return{connected:true,tools:listed.tools.map(t=>t.name)};}catch(e){if(e instanceof UnauthorizedError&&provider.authorizationUrl)return{redirect:provider.authorizationUrl};throw e;}}
export async function finishThndr(sessionId:string,redirectUrl:string,params:URLSearchParams){const provider=new ThndrOAuthProvider(sessionId,redirectUrl);const expected=await provider.getState();if(!expected||params.get("state")!==expected)throw new Error("Thndr OAuth state validation failed");const transport=new StreamableHTTPClientTransport(new URL(SERVER_URL),{authProvider:provider});await transport.finishAuth(params);const client=new Client({name:"market-intelligence-ai",version:"1.0.0"});await client.connect(new StreamableHTTPClientTransport(new URL(SERVER_URL),{authProvider:provider}));const listed=await client.listTools();const names=listed.tools.map(t=>t.name);await provider.saveConnectionMeta(names);await client.close();return{connected:true,tools:names};}
export async function thndrStatus(sessionId:string,redirectUrl:string){return new ThndrOAuthProvider(sessionId,redirectUrl).getMeta();}
export async function fetchThndrMarketWatch(sessionId:string,redirectUrl:string){const provider=new ThndrOAuthProvider(sessionId,redirectUrl);const client=new Client({name:"market-intelligence-ai",version:"1.0.0"});await client.connect(new StreamableHTTPClientTransport(new URL(SERVER_URL),{authProvider:provider}));const listed=await client.listTools();if(!listed.tools.some(t=>t.name==="get_market_watch")){await client.close();throw new Error("Allow the read-only get_market_watch tool in Thndr, then reconnect.");}const result=await client.callTool({name:"get_market_watch",arguments:{}});await db().query("INSERT INTO thndr_market_snapshots(session_id,snapshot) VALUES($1,$2::jsonb)",[sessionId,JSON.stringify(result)]);await client.close();return result;}
