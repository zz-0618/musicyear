import { GameRoom } from './room.js';
export { GameRoom };
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers}});
const enc=new TextEncoder();
async function signature(secret,text){const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(text)))).map(x=>x.toString(16).padStart(2,'0')).join('');}
async function authorized(request,env){const raw=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('beatline_admin='))?.split('=')[1]||'';const [exp,sig]=raw.split('.');if(!exp||!/^[0-9]{10,13}$/.test(exp)||Number(exp)<Date.now()||!/^[a-f0-9]{64}$/.test(sig||'')||!env.MUSICYEAR_ADMIN_PASSWORD)return false;return (await signature(env.MUSICYEAR_ADMIN_PASSWORD,exp))===sig;}
const cookie=(value,maxAge)=>`beatline_admin=${value}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${maxAge}`;
const originOK=request=>{const o=request.headers.get('Origin');return o===new URL(request.url).origin;};
async function upstream(env,body){const response=await fetch(env.MUSICYEAR_API_URL,{method:body?'POST':'GET',headers:body?{'Content-Type':'text/plain;charset=utf-8'}:{},body:body?JSON.stringify({...body,apiKey:env.MUSICYEAR_API_KEY}):undefined,redirect:'follow'});if(!response.ok)throw Error('Google API HTTP '+response.status);const data=await response.json();if(!data||typeof data.success!=='boolean')throw Error('Invalid Google API response');return data;}
export default {async fetch(request,env){const url=new URL(request.url);if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
if(url.pathname.startsWith('/api/room/')){
  const parts=url.pathname.split('/');const action=parts[3];let code=String(url.searchParams.get('code')||'').toUpperCase();
  if(action==='create'){if(request.method!=='POST')return json({error:'Method not allowed'},405);const b=await request.json();for(let i=0;i<8;i++){code=String(100000+Math.floor(Math.random()*900000));const stub=env.ROOMS.getByName(code);const check=await stub.fetch('https://room.internal/exists');if((await check.json()).exists)continue;const res=await stub.fetch(new Request('https://room.internal/join',{method:'POST',body:JSON.stringify({...b,create:true,code})}));if(res.ok)return res;}return json({error:'無法建立房間'},503);}
  if(!/^\d{6}$/.test(code))return json({error:'房間代碼須為六位數'},400);
  const stub=env.ROOMS.getByName(code);const target=new URL('https://room.internal/'+(action==='join'?'join':action==='start'?'start':action==='action'?'action':action==='ws'?'ws':'state'));
  for(const [k,v] of url.searchParams)if(k!=='code')target.searchParams.set(k,v);
  if(action==='start'){const b=await request.json();try{const data=await upstream(env);if(!data.success)throw Error('API failed');b.songs=data.songs;return stub.fetch(new Request(target,{method:'POST',body:JSON.stringify(b)}));}catch(e){return json({error:'無法取得歌曲資料'},502);}}
  return stub.fetch(new Request(target,request));
}

const path=url.pathname;const method=request.method;
  if(path==='/api/feedback'&&method==='POST'){
    if(!originOK(request))return json({success:false,error:'來源不符'},403);
    if(!env.MUSICYEAR_API_KEY||!env.MUSICYEAR_API_URL)return json({success:false,error:'Worker 設定不完整'},503);
    try{
      if(Number(request.headers.get('Content-Length')||0)>12000)return json({success:false,error:'內容過長'},413);
      const b=await request.json();
      const email=String(b.email||'').trim(),nickname=String(b.nickname||'').trim(),type=String(b.type||''),content=String(b.content||'').trim();
      if(email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!nickname||nickname.length>50||!['遊玩方式','遊玩介面','手機連線','曲庫資料錯誤','曲庫新增建議','其他'].includes(type)||!content||content.length>5000)return json({success:false,error:'請確認回報欄位'},400);
      const result=await upstream(env,{action:'feedback',feedback:{email,nickname,type,content}});
      return json(result,result.success?200:400);
    }catch(e){console.error(e);return json({success:false,error:'回報送出失敗'},502);}
  }
if(path==='/api/songs'&&method==='GET'){try{const result=await upstream(env);return json(result,result.success?200:502);}catch(e){console.error(e);return json({success:false,error:'無法讀取 Google Sheets'},502);}}
if(path==='/api/admin/status'&&method==='GET')return json({authenticated:await authorized(request,env)});
if(path==='/api/admin/login'&&method==='POST'){
if(!originOK(request))return json({success:false,error:'來源不符'},403);
try{const body=await request.json();if(!env.MUSICYEAR_ADMIN_PASSWORD||typeof body.password!=='string'||body.password.length>256||body.password!==env.MUSICYEAR_ADMIN_PASSWORD)return json({success:false,error:'管理員密碼不正確'},401);
const exp=String(Date.now()+8*60*60*1000);return json({success:true},200,{'Set-Cookie':cookie(`${exp}.${await signature(env.MUSICYEAR_ADMIN_PASSWORD,exp)}`,8*60*60)});
}catch{return json({success:false,error:'登入格式錯誤'},400);}}
if(path==='/api/admin/logout'&&method==='POST'){if(!originOK(request))return json({success:false},403);return json({success:true},200,{'Set-Cookie':cookie('',0)});}
if(path==='/api/songs'&&method==='POST'){
if(!originOK(request)||!(await authorized(request,env)))return json({success:false,error:'請先以管理員身分登入'},403);
if(!env.MUSICYEAR_API_KEY||!env.MUSICYEAR_API_URL)return json({success:false,error:'Worker 機密設定不完整'},503);
try{const body=await request.json();if(!['add','update','delete'].includes(body.action))return json({success:false,error:'不支援的操作'},400);
if(body.action==='delete'){if(typeof body.id!=='string'||!body.id||body.id.length>200)return json({success:false,error:'ID 不正確'},400);}
else {const s=body.song;if(!s||typeof s!=='object'||!['kpop','rap'].includes(s.genre)||!String(s.title||'').trim()||!String(s.artist||'').trim()||!Number.isInteger(Number(s.year))||Number(s.year)<1900||Number(s.year)>2100||!String(s.id||'').trim()||String(s.id).length>200||!(s.videoId===''||/^[\w-]{11}$/.test(s.videoId||'')))return json({success:false,error:'歌曲資料不正確'},400);
body.song={...s,artistAliases:Array.isArray(s.artistAliases)?s.artistAliases.join(','):String(s.artistAliases||''),titleAliases:Array.isArray(s.titleAliases)?s.titleAliases.join(','):String(s.titleAliases||'')};}
const result=await upstream(env,body);return json(result,result.success?200:400);
}catch(e){console.error(e);return json({success:false,error:'寫入 Google Sheets 失敗'},502);}}
return json({success:false,error:'Not found'},404);
}};
