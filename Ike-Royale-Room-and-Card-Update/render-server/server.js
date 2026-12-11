'use strict';
const http=require('node:http');
const crypto=require('node:crypto');
const E=require('./engine');
const {CARD_STATS,check_,deck_,member_,begin_,finish_,step_,view_,spawn_}=E;
const SECRET=process.env.IKE_WS_SECRET||'';
const PORT=Number(process.env.PORT||8080);
const MAX_ROOMS=20, MAX_QUEUE=60, MAX_CONNECTIONS=100, ROOM_IDLE=600000, DISCONNECT_GRACE=30000;
const TICK=50, SNAP=100;
const now=()=>Date.now();
function sign(obj){const p=Buffer.from(JSON.stringify(obj)).toString('base64url');return p+'.'+crypto.createHmac('sha256',SECRET).update(p).digest('base64url');}
// School-friendly nickname moderation. Heuristic; not a complete moderation service.
function nicknameAllowed_(name){
 if(typeof name!=='string'||!/^[A-Za-z0-9_]{3,18}$/.test(name))return false;
 const raw=name.toLowerCase();
 if(raw==='scunthorpe')return true;
 const fold=s=>s.replace(/[0134578]/g,c=>({'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','8':'b'}[c]));
 const forms=[raw,fold(raw)].flatMap(s=>{const compact=s.replace(/_/g,'');return [compact,compact.replace(/(.)\1{2,}/g,'$1$1'),compact.replace(/(.)\1+/g,'$1')];});
 const blocked=/fuck|fuk|fck|shit|sh1t|bitch|bich|cunt|pussy|whore|slut|retard|nigg|nigga|fagg|fagot|chink|kike|wetback|nazis?|hitler|rapist|porn|hentai|blowjob|handjob|dildo|kill(yourself|urself)|killyourself/;
 const short=/^(ass|arse|tit|tits|fag|cum|sex|hoe|wtf|stfu|dick|cock|spic|kys|rape)$/;
 if(forms.some(s=>blocked.test(s)||short.test(s)))return false;
 if(raw.split(/_+/).some(s=>short.test(fold(s))))return false;
 if(/^eagle_?[a-f0-9]{8}$/.test(raw)||/^(admin|administrator|moderator|mod|staff|owner|support|official|ikeroyale|ikeroyaleadmin)$/.test(raw))return false;
 if(/\d{7,}/.test(raw))return false;
 return true;
}
function safeNickname_(alias,id){
 if(typeof alias==='string'&&(/^Eagle-[A-F0-9]{8}$/i.test(alias)||nicknameAllowed_(alias)))return alias;
 return 'Eagle-'+String(id).slice(0,8).toUpperCase();
}
function read(ticket){check_(typeof ticket==='string'&&ticket.length<4096,'Invalid ticket');const a=ticket.split('.');check_(a.length===2,'Invalid ticket');const sig=crypto.createHmac('sha256',SECRET).update(a[0]).digest();const given=Buffer.from(a[1],'base64url');check_(given.length===sig.length&&crypto.timingSafeEqual(given,sig),'Invalid ticket');const p=JSON.parse(Buffer.from(a[0],'base64url'));check_(p.type==='ticket'&&typeof p.id==='string'&&/^[a-f0-9]{32}$/.test(p.id)&&typeof p.alias==='string'&&p.alias.length<=30&&Number.isFinite(p.trophies)&&p.trophies>=0&&p.exp>now()&&p.exp<now()+180000,'Expired or invalid ticket');p.alias=safeNickname_(p.alias,p.id);return p;}
function createGame(){
 const rooms=new Map(), players=new Map(), queue=new Map(), receipts=new Map();
 function send(s,m){if(s&&s.readyState===1&&s.bufferedAmount<256000)try{s.send(JSON.stringify(m));}catch{}}
 const view=(r,id)=>{const i=r.players.findIndex(p=>p.id===id);check_(i>=0,'Not a member');return view_(r,i);};
 function state(r,except){for(const p of r.players){const s=players.get(p.id)?.socket;if(s!==except)send(s,{type:'state',data:view(r,p.id)});}}
 function publishReceipt(r){if(!r.ranked||r.status!=='finished'||r.receipt)return;r.receipt=sign({type:'result',code:r.code,players:r.players.map(({id,alias})=>({id,alias})),winner:r.winner,ended:r.ended});receipts.set(r.code,{receipt:r.receipt,ids:r.players.map(p=>p.id),acks:new Set(),ended:r.ended});for(const p of r.players)send(players.get(p.id)?.socket,{type:'receipt',receipt:r.receipt});}
 function result(r){if(r.status==='finished'&&!r.announced){r.announced=true;r.ended=r.ended||now();state(r);publishReceipt(r);}}
 function active(p){const r=rooms.get(p.room);return r&&(r.status==='play'||r.status==='waiting')?r:null;}
 function addRoom(p,deck,ranked){check_(rooms.size<MAX_ROOMS,'Server is full; try later');check_(!active(p),'Finish your current match first');let code;do{code=crypto.randomBytes(4).toString('hex').toUpperCase();}while(rooms.has(code)||receipts.has(code));const r={code,ranked,status:'waiting',created:now(),players:[member_(p,deck,now())]};rooms.set(code,r);p.room=code;return r;}
 function start(r,p,deck){check_(r.status==='waiting'&&r.players.length===1&&r.players[0].id!==p.id,'Room not available');check_(!active(p),'Finish your current match first');r.players.push(member_(p,deck,now()));p.room=r.code;begin_(r,now());r.last=now();r.snap=0;}
 function range(ms){return ms>=60000?Infinity:150+150*Math.floor(Math.max(0,ms)/10000);}
 function queueView(q){return {status:'searching',waited:Math.floor((now()-q.since)/1000),range:Math.min(999999,range(now()-q.since)),trophies:q.player.trophies};}
 function tryMatch(){const list=[...queue.values()].sort((a,b)=>a.since-b.since);for(const a of list){if(!queue.has(a.player.id)||active(a.player)||a.player.socket?.readyState!==1)continue;const b=list.find(x=>x!==a&&queue.has(x.player.id)&&!active(x.player)&&x.player.socket?.readyState===1&&Math.abs(a.player.trophies-x.player.trophies)<=Math.min(range(now()-a.since),range(now()-x.since)));if(!b||rooms.size>=MAX_ROOMS)continue;const r=addRoom(a.player,a.deck,true);start(r,b.player,b.deck);queue.delete(a.player.id);queue.delete(b.player.id);state(r);}}
 function handle(p,action,a={}){
  const r=rooms.get(p.room);if(action==='queue'){if(active(p)){check_(r.ranked&&r.status==='play','Finish your current match first');return view(r,p.id);}let q=queue.get(p.id);check_(typeof a.searchId==='string'&&/^[a-f0-9]{32}$/.test(a.searchId),'Invalid search');if(q&&q.searchId!==a.searchId)throw Error('Already searching');if(!q){check_(queue.size<MAX_QUEUE,'Queue is full');q={player:p,deck:deck_(a.deck),searchId:a.searchId,since:now()};queue.set(p.id,q);}tryMatch();const matched=active(p);return matched?view(matched,p.id):queueView(q);}
  if(action==='cancelSearch'){if(active(p)&&r.status==='play')return view(r,p.id);queue.delete(p.id);return {status:'cancelled'};}
  if(action==='create'){check_(!queue.has(p.id),'Cancel matchmaking first');if(r&&r.status==='waiting'&&r.players[0].id===p.id)return view(r,p.id);return view(addRoom(p,deck_(a.deck),false),p.id);}
  if(action==='join'){check_(!queue.has(p.id),'Cancel matchmaking first');check_(typeof a.code==='string'&&/^[A-F0-9]{8}$/.test(a.code),'Invalid room code');const room=rooms.get(a.code);check_(room,'Room not found');if(room.players.some(x=>x.id===p.id))return view(room,p.id);start(room,p,deck_(a.deck));state(room,p.socket);return view(room,p.id);}
  check_(r&&a.code===r.code,'Room not found');const i=r.players.findIndex(x=>x.id===p.id);check_(i>=0,'Not a member');
  if(action==='poll')return view(r,p.id);
  if(action==='leave'){if(r.status==='waiting')r.status='cancelled';else if(r.status==='play')finish_(r,1-i,now());result(r);return view(r,p.id);}
  check_(action==='deploy'&&r.status==='play','Match not active');const m=r.players[i],c=CARD_STATS[a.card];check_(Number.isInteger(a.card)&&m.hand.includes(a.card)&&c&&m.energy+1e-8>=c.cost,'Card unavailable or not enough elixir');const {x,z}=a,sgn=i===0?1:-1;check_(Number.isFinite(x)&&Number.isFinite(z)&&Math.abs(x)<=6.4&&z*sgn<=12,'Invalid placement');const foe=r.towers.find(t=>t.team!==i&&!t.king&&Math.sign(t.x)===Math.sign(x||1));check_(z*sgn>=(foe&&foe.hp<=0?-5.5:1.8),'Deploy on your half');const n={RoyalHogs:4,Skeleton:5,Archer:2,Barb:3,Swarm:3,EliteBarbs:2}[c.role]||1;check_(r.units.length+n<=80,'Arena is full');m.energy=Math.max(0,m.energy-c.cost);m.hand[m.hand.indexOf(a.card)]=m.queue.shift();m.queue.push(a.card);for(let j=0;j<n;j++)spawn_(r,a.card,i,Math.max(-6.6,Math.min(6.6,x+(j-(n-1)/2)*1.1)),z+(n>1?(j%2)*.5*sgn:0),n>1&&c.role!=='EliteBarbs');state(r,p.socket);return view(r,p.id);
 }
 function attach(s,ticket){const t=read(ticket);let p=players.get(t.id);if(p){const old=p.socket;p.socket=s;if(old&&old!==s)old.close(4001,'Signed in on another tab');p.alias=t.alias;p.trophies=t.trophies;p.disconnected=0;}else{p={id:t.id,alias:t.alias,trophies:t.trophies,socket:s,room:'',disconnected:0};players.set(p.id,p);}s.player=p;send(s,{type:'ready'});const r=active(p);if(r)send(s,{type:'state',data:view(r,p.id)});for(const x of receipts.values())if(x.ids.includes(p.id)&&!x.acks.has(p.id))send(s,{type:'receipt',receipt:x.receipt});return p;}
 function close(s){const p=s.player;if(!p||p.socket!==s)return;p.socket=null;p.disconnected=now();queue.delete(p.id);}
 function tick(){const t=now();tryMatch();for(const [id,q] of queue)if(t-q.since>600000||q.player.socket?.readyState!==1)queue.delete(id);for(const [code,r] of rooms){if(r.status==='waiting'&&(t-r.created>ROOM_IDLE||!players.get(r.players[0].id)?.socket&&t-(players.get(r.players[0].id)?.disconnected||t)>DISCONNECT_GRACE)){r.status='cancelled';r.ended=t;state(r);}if(r.status==='play'){
  const gone=r.players.map(p=>{const x=players.get(p.id);return !x?.socket&&t-(x?.disconnected||t)>DISCONNECT_GRACE;});if(gone[0]&&gone[1]){r.status='cancelled';r.ended=t;state(r);}else if(gone[0]||gone[1])finish_(r,gone[0]?1:0,t);
  let elapsed=Math.min(.25,Math.max(0,(t-r.last)/1000));r.last=t;while(elapsed>0.00001&&r.status==='play'){const dt=Math.min(.05,elapsed);step_(r,dt,t);elapsed-=dt;}if(r.status==='play'&&t-r.snap>=SNAP){r.snap=t;state(r);}result(r);
 }if((r.status==='finished'||r.status==='cancelled')&&t-(r.ended||r.created)>120000)rooms.delete(code);}
 for(const [code,x] of receipts){if(x.acks.size===2||t-x.ended>86400000){receipts.delete(code);continue;}if(t-(x.lastSend||x.ended)>5000){x.lastSend=t;for(const id of x.ids)if(!x.acks.has(id))send(players.get(id)?.socket,{type:'receipt',receipt:x.receipt});}}
 for(const [id,p] of players)if(!p.socket&&!active(p)&&!queue.has(id)&&t-p.disconnected>120000)players.delete(id);
 }
 function receiptAck(p,receipt){for(const x of receipts.values())if(x.receipt===receipt&&x.ids.includes(p.id))x.acks.add(p.id);}
 return {rooms,players,queue,receipts,send,attach,close,handle,tick,receiptAck};
}
// Anonymous active-tab presence. Tokens are random per page load, never persisted.
function createPresence({clock=now,ttl=60000,max=5000}={}){
 const sessions=new Map();
 function prune(){const t=clock();for(const [token,expires] of sessions)if(expires<=t)sessions.delete(token);}
 function handle(req,res){
  if(req.url!=='/presence')return false;
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','X-Content-Type-Options':'nosniff'};
  function reply(status,data){if(res.destroyed||res.writableEnded)return;res.writeHead(status,headers);res.end(status===204?undefined:JSON.stringify(data));}
  if(req.method==='OPTIONS'){reply(204);return true;}
  if(req.method!=='POST'){reply(405,{error:'POST required'});return true;}
  if(Number(req.headers['content-length']||0)>32){req.resume();reply(413,{error:'Invalid token'});return true;}
  let body='',size=0,invalid=false;
  req.on('data',chunk=>{size+=chunk.length;if(size>32){invalid=true;reply(413,{error:'Invalid token'});return;}if(!invalid)body+=chunk.toString('ascii');});
  req.on('error',()=>{invalid=true;});
  req.on('end',()=>{
   if(invalid)return;
   if(size!==32||!/^[a-f0-9]{32}$/.test(body)){reply(400,{error:'Invalid token'});return;}
   prune();
   if(!sessions.has(body)&&sessions.size>=max){reply(503,{error:'Presence capacity reached'});return;}
   sessions.set(body,clock()+ttl);
   reply(200,{online:sessions.size});
  });
  return true;
 }
 return {handle,prune};
}
// Private, signed password hashing endpoint for the Apps Script backend.
function createPasswordService(secret=SECRET){
 let active=0;const seen=new Map();
 const derive=(password,salt)=>new Promise((resolve,reject)=>crypto.scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},(err,key)=>err?reject(err):resolve(key)));
 return function handle(req,res){
  if(req.url!=='/internal/password-v1')return false;
  function reply(status,data){if(res.destroyed||res.writableEnded)return;res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
  if(req.method!=='POST'||secret.length<32){reply(403,{error:'Forbidden'});return true;}
  let chunks=[],size=0,bad=false;
  req.on('data',chunk=>{size+=chunk.length;if(size>4096){bad=true;reply(413,{error:'Too large'});}else if(!bad)chunks.push(chunk);});
  req.on('error',()=>{bad=true;});
  req.on('end',async()=>{
   if(bad)return;
   const raw=Buffer.concat(chunks),provided=String(req.headers['x-ike-signature']||''),expected=crypto.createHmac('sha256',secret).update(raw).digest();
   if(!/^[A-Za-z0-9_-]{43}$/.test(provided)){reply(403,{error:'Forbidden'});return;}
   const sig=Buffer.from(provided,'base64url');if(sig.length!==expected.length||!crypto.timingSafeEqual(sig,expected)){reply(403,{error:'Forbidden'});return;}
   let a;try{a=JSON.parse(raw.toString('utf8'));}catch{reply(400,{error:'Invalid request'});return;}
   const t=Date.now();for(const [k,v] of seen)if(v<t)seen.delete(k);
   if(!a||!Number.isFinite(a.time)||Math.abs(t-a.time)>120000||typeof a.nonce!=='string'||!(/^[a-f0-9]{32}$/.test(a.nonce))||seen.has(a.nonce)||typeof a.password!=='string'||a.password.length<8||a.password.length>128||!['hash','verify'].includes(a.op)){reply(400,{error:'Invalid request'});return;}
   if(active>=4||seen.size>=2000){reply(503,{error:'Busy'});return;}
   seen.set(a.nonce,t+240000);active++;
   try{
    if(a.op==='hash'){const salt=crypto.randomBytes(16),key=await derive(a.password,salt);reply(200,{hash:'scrypt-v1$'+salt.toString('hex')+'$'+key.toString('hex')});}
    else{const m=typeof a.hash==='string'&&a.hash.match(/^scrypt-v1\$([0-9a-f]{32})\$([0-9a-f]{128})$/);if(!m){reply(400,{error:'Invalid hash'});return;}const key=await derive(a.password,Buffer.from(m[1],'hex'));reply(200,{ok:crypto.timingSafeEqual(key,Buffer.from(m[2],'hex'))});}
   }catch{reply(503,{error:'Account service unavailable'});}finally{active--;}
  });return true;
 };
}
function main(){check_(SECRET.length>=32,'Set IKE_WS_SECRET to a private random value of at least 32 characters.');const {WebSocketServer}=require('ws');const game=createGame();const presence=createPresence();const passwordService=createPasswordService();setInterval(presence.prune,15000).unref();const server=http.createServer((req,res)=>{if(passwordService(req,res)||presence.handle(req,res))return;res.writeHead(req.url==='/'||req.url==='/health'?200:404,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:req.url==='/'||req.url==='/health',service:'IKE Royale real-time backend'}));});const wss=new WebSocketServer({noServer:true,maxPayload:8192,perMessageDeflate:false});server.on('upgrade',(req,socket,head)=>{if(req.url!=='/ws'||wss.clients.size>=MAX_CONNECTIONS){socket.destroy();return;}wss.handleUpgrade(req,socket,head,s=>wss.emit('connection',s,req));});wss.on('connection',s=>{let count=0,windowStart=now(),alive=true;const authTimeout=setTimeout(()=>{if(!s.player)s.close(4000,'Authentication required');},10000);s.on('pong',()=>{alive=true});s.on('error',()=>{});s.on('close',()=>{clearTimeout(authTimeout);game.close(s);});s.on('message',raw=>{let m;try{if(now()-windowStart>1000){windowStart=now();count=0;}if(++count>25){s.close(4008,'Rate limit');return;}m=JSON.parse(raw.toString());if(!s.player){check_(m.type==='auth','Authenticate first');game.attach(s,m.ticket);clearTimeout(authTimeout);return;}check_(s.player.socket===s,'Session replaced');if(m.type==='ping'){game.send(s,{type:'pong',sent:m.sent});return;}if(m.type==='receiptAck'){game.receiptAck(s.player,m.receipt);return;}check_(m.type==='rpc'&&Number.isSafeInteger(m.id)&&typeof m.action==='string','Invalid message');const data=game.handle(s.player,m.action,m.args||{});game.send(s,{type:'response',id:m.id,data});}catch(e){game.send(s,m?.type==='rpc'?{type:'response',id:m.id,error:e.message}:{type:'error',error:e.message});if(!s.player)s.close(4003,'Authentication failed');}});s.heartbeat=()=>{if(!alive)return s.terminate();alive=false;s.ping();};});setInterval(()=>{for(const s of wss.clients)s.heartbeat();},15000).unref();setInterval(()=>{try{game.tick()}catch(e){console.error('Simulation error:',e.message);}},TICK);server.listen(PORT,'0.0.0.0',()=>console.log('IKE Royale server ready on port '+PORT));}
if(require.main===module)main();
module.exports={createGame,sign,read,createPresence,createPasswordService};
