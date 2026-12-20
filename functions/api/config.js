export async function onRequestGet({env}){return Response.json({whatsapp:(env.WHATSAPP_NUMBER||"9647711667730").replace(/\\D/g,"")});}
