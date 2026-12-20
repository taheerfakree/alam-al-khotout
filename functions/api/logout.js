import {isAdmin,cookie} from "../_lib/auth.js";
export async function onRequestPost({request,env}){if(!await isAdmin(request,env.SESSION_SECRET))return Response.json({error:"يلزم تسجيل الدخول"},{status:401});return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Set-Cookie":cookie("",0)}});}
