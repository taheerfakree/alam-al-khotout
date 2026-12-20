import {db,shape} from "../_lib/db.js";
export async function onRequestGet({env}){try{const rows=await db(env,"phone_numbers?select=id,phone_number,price,status&status=eq.available&order=created_at.desc");return Response.json((rows||[]).map(shape));}catch(e){return Response.json({error:e.message},{status:500});}}
