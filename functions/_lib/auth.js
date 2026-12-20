const enc = new TextEncoder();
function b64(bytes){let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/=/g,"").replace(/\\+/g,"-").replace(/\\//g,"_");}
function unb64(s){s=s.replace(/-/g,"+").replace(/_/g,"/");while(s.length%4)s+="=";return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
async function key(secret){return crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);}
export async function makeSession(secret){const payload=b64(enc.encode(JSON.stringify({admin:true,exp:Date.now()+8*60*60*1000})));const k=await key(secret);const sig=b64(new Uint8Array(await crypto.subtle.sign("HMAC",k,enc.encode(payload))));return payload+"."+sig;}
export async function isAdmin(request,secret){try{const cookie=request.headers.get("Cookie")||"";const m=cookie.match(/(?:^|;\\s*)alam_admin=([^;]+)/);if(!m)return false;const [payload,sig]=m[1].split(".");if(!payload||!sig)return false;const k=await key(secret);const ok=await crypto.subtle.verify("HMAC",k,unb64(sig),enc.encode(payload));if(!ok)return false;const data=JSON.parse(new TextDecoder().decode(unb64(payload)));return data.admin===true&&data.exp>Date.now();}catch{return false;}}
export const cookie=(value,maxAge)=>`alam_admin=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
