const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...headers}});
const clean=(s)=>String(s||"").replace(/\\D/g,"");
const valid=(b)=>typeof b?.number==="string"&&/^0?7\\d{9,10}$/.test(b.number)&&Number.isSafeInteger(Number(b.price))&&Number(b.price)>0;
async function signature(payload,secret){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(payload));return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g,"").replace(/\\+/g,"-").replace(/\\//g,"_");}
async function makeCookie(env){const payload=btoa(JSON.stringify({admin:true,exp:Date.now()+28800000})).replace(/=/g,"").replace(/\\+/g,"-").replace(/\\//g,"_");return payload+"."+await signature(payload,env.SESSION_SECRET);}
async function isAdmin(req,env){try{if(!env.SESSION_SECRET)return false;const c=req.headers.get("Cookie")||"";const m=c.match(/(?:^|;\\s*)alam_admin=([^;]+)/);if(!m)return false;const [p,s]=m[1].split(".");if(!p||!s||s!==await signature(p,env.SESSION_SECRET))return false;const data=JSON.parse(atob(p.replace(/-/g,"+").replace(/_/g,"/")));return data.admin===true&&data.exp>Date.now();}catch{return false;}}
const cookie=(v,age)=>`alam_admin=${v}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${age}`;
async function db(env,path,method="GET",body){if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)throw new Error("إعدادات قاعدة البيانات غير مكتملة");const base=env.SUPABASE_URL.replace(/\\/$/,"");const r=await fetch(base+"/rest/v1/"+path,{method,headers:{"apikey":env.SUPABASE_SERVICE_ROLE_KEY,"Authorization":"Bearer "+env.SUPABASE_SERVICE_ROLE_KEY,"Content-Type":"application/json","Prefer":"return=representation"},...(body===undefined?{}:{body:JSON.stringify(body)})});const t=await r.text();let d;try{d=t?JSON.parse(t):null}catch{d=t}if(!r.ok)throw new Error("خطأ في قاعدة البيانات ("+r.status+")");return d;}
const shape=r=>({id:r.id,number:r.phone_number,price:Number(r.price),active:r.status==="available"});
async function api(req,env){const u=new URL(req.url),p=u.pathname,m=req.method;
try{
 if(p==="/api/config"&&m==="GET")return json({whatsapp:clean(env.WHATSAPP_NUMBER||"9647711667730")});
 if(p==="/api/login"&&m==="POST"){const b=await req.json();if(!env.ADMIN_PASSWORD||String(env.ADMIN_PASSWORD).length<12||!env.SESSION_SECRET||String(env.SESSION_SECRET).length<32||b.username!==(env.ADMIN_USERNAME||"Taheer")||b.password!==env.ADMIN_PASSWORD)return json({error:"اسم المستخدم أو كلمة المرور غير صحيحة" },401);return json({ok:true},200,{"Set-Cookie":cookie(await makeCookie(env),28800)});}
 if(p==="/api/logout"&&m==="POST"){if(!await isAdmin(req,env))return json({error:"يلزم تسجيل الدخول"},401);return json({ok:true},200,{"Set-Cookie":cookie("",0)});}
 if(p==="/api/products"&&m==="GET"){const rows=await db(env,"phone_numbers?select=id,phone_number,price,status&status=eq.available&order=created_at.desc");return json((rows||[]).map(shape));}
 if(p.startsWith("/api/admin/")){if(!await isAdmin(req,env))return json({error:"يلزم تسجيل الدخول"},401);
 if(p==="/api/admin/products"&&m==="GET"){const rows=await db(env,"phone_numbers?select=id,phone_number,price,status,created_at&order=created_at.desc");return json((rows||[]).map(shape));}
 if(p==="/api/admin/products"&&m==="POST"){const b=await req.json();if(!valid(b))return json({error:"تحقق من رقم الهاتف والسعر"},400);const rows=await db(env,"phone_numbers","POST",{phone_number:b.number,price:Number(b.price),status:"available"});return json({id:rows?.[0]?.id});}
 const match=p.match(/^\\/api\\/admin\\/products\\/([^/]+)$/);if(match){const id=encodeURIComponent(match[1]);if(m==="PUT"){const b=await req.json();if(!valid(b))return json({error:"تحقق من رقم الهاتف والسعر"},400);const rows=await db(env,"phone_numbers?id=eq."+id,"PATCH",{phone_number:b.number,price:Number(b.price),status:b.active===false?"sold":"available"});if(!rows?.length)return json({error:"الرقم غير موجود"},404);return json({ok:true});}if(m==="DELETE"){const rows=await db(env,"phone_numbers?id=eq."+id,"DELETE");if(!rows?.length)return json({error:"الرقم غير موجود"},404);return json({ok:true});}}
 }
 return json({error:"المسار غير موجود"},404);
}catch(e){return json({error:e.message||"حدث خطأ في الخادم"},500);}
}
export default {async fetch(request,env){const url=new URL(request.url);if(url.pathname.startsWith("/api/"))return api(request,env);return env.ASSETS.fetch(request);}};
