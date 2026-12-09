// Small private pilot. Server owns the match clock, energy, card cycle and results.
const ROOM_LIMIT=500,PLAYER_LIMIT=500,WAIT_LIMIT=600000,IDLE_LIMIT=90000,UNIT_LIMIT=80;
const SRANGE={Lumberjack:.7,MegaKnight:1.2,MiniPekka:.8,RoyalHogs:.75,Archer:4.5,Wizard:4.5,Lightning:4.5,Frost:4.5,Bomber:5,Sniper:7,Pyro:4.5};
const SRATE={Lumberjack:.8,MegaKnight:1.7,MiniPekka:1.6,RoyalHogs:1.2,Jumper:.8,Bomber:1.6,Sniper:1.8,Ninja:.7,Valk:1.1,Pyro:1.3};
const SSPEED={Slow:1.2,Medium:1.8,Fast:2.8,"Very Fast":3.5};
function doGet(){return HtmlService.createHtmlOutputFromFile('Index').setTitle('IKE Royale').addMetaTag('viewport','width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);}
// Public in the editor, but not usable by a game client: refuse setup if already initialized.
function setup(){const lock=LockService.getScriptLock();lock.waitLock(10000);try{const p=PropertiesService.getScriptProperties();if(p.getProperty('IKE_DB_V2'))return 'Already configured';const s=SpreadsheetApp.create('IKE Royale — private online pilot');s.getSheets()[0].setName('Players').appendRow(['ID','JSON']);s.insertSheet('Rooms').appendRow(['Code','JSON']);p.setProperty('IKE_DB_V2',s.getId());return 'Private database created';}finally{try{SpreadsheetApp.flush();}finally{lock.releaseLock();}}}
function check_(x,m){if(!x)throw Error(m);}
function uuid_(){return Utilities.getUuid().replace(/-/g,'');}
function sheets_(){const k=PropertiesService.getScriptProperties().getProperty('IKE_DB_V2');check_(k,'Owner must run setup first.');const d=SpreadsheetApp.openById(k);return [d.getSheetByName('Players'),d.getSheetByName('Rooms')];}
function get_(s,k){let n=s.getLastRow();if(n<2)return null;let c=s.getRange(2,1,n-1,1).createTextFinder(k).matchEntireCell(true).findNext();return c?{row:c.getRow(),v:JSON.parse(s.getRange(c.getRow(),2).getValue())}:null;}
function put_(s,k,v,row){let j=JSON.stringify(v);check_(j.length<49000,'Room capacity reached');if(row)s.getRange(row,2).setValue(j);else s.appendRow([k,j]);}
function all_(s){return s.getLastRow()<2?[]:s.getRange(2,2,s.getLastRow()-1,1).getValues().map(x=>JSON.parse(x[0]));}
function auth_(s,a){check_(typeof a.id==='string'&&/^[a-f0-9]{32}$/i.test(a.id)&&typeof a.token==='string','Sign in first');let p=get_(s,a.id);check_(p&&p.v.token===a.token,'Invalid profile');return p.v;}
function deck_(d){check_(Array.isArray(d)&&d.length===8&&new Set(d).size===8&&d.every(i=>Number.isInteger(i)&&i>=0&&i<CARD_STATS.length),'Choose eight distinct original cards');return d.slice();}
function member_(p,d,now){d=deck_(d);for(let i=d.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[d[i],d[j]]=[d[j],d[i]]}return {id:p.id,alias:p.alias,energy:7,hand:d.slice(0,4),queue:d.slice(4),seen:now};}
function newTower_(team,x,z,king){return {team,x,z,king,hp:king?3500:2200,max:king?3500:2200,cd:1,on:!king,r:king?1.5:1.2,isT:true};}
function begin_(r,now){r.status='play';r.last=now;r.remaining=180;r.overtime=false;r.crowns=[0,0];r.units=[];r.towers=[];r.serial=0;r.zones=[];r.shots=[];for(let team=0;team<2;team++){const s=team===0?1:-1;for(const x of [-4,4])r.towers.push(newTower_(team,x,s*8.2,false));r.towers.push(newTower_(team,0,s*10.8,true));}}
function finish_(r,w,now){if(r.status!=='play')return;r.status='finished';r.winner=w;r.ended=now;}
function distance_(a,b){return Math.hypot(a.x-b.x,a.z-b.z);}
function spawn_(r,card,team,x,z,mini){if(r.units.length>=UNIT_LIMIT)return;const c=CARD_STATS[card],pk=c.perk;const hp=c.hp*(mini&&c.role!=='RoyalHogs'?.4:1)*(pk==='Sturdy'?1.25:1);r.units.push({id:++r.serial,card,team,x,z,mini:!!mini,hp,max:hp,cd:['RoyalHogs','Lumberjack'].includes(c.role)?.4:.5,jumpCd:0,first:true,slow:0,shield:0,drop:['RoyalHogs','Lumberjack','MegaKnight','MiniPekka'].includes(c.role)?1:.33,yaw:team===0?Math.PI:0,zone:0});}
function score_(r,o,d,now){if(o.hp<=0)return;o.hp=Math.max(0,o.hp-d*(o.shield>0?.5:1));if(o.isT){if(o.king)o.on=true;if(o.hp===0){r.crowns[1-o.team]+=o.king?3:1;for(const k of r.towers)if(k.team===o.team&&k.king)k.on=true;if(o.king||r.overtime)finish_(r,1-o.team,now)}}else if(o.hp===0&&CARD_STATS[o.card].role==='Golem'&&!o.mini){spawn_(r,o.card,o.team,o.x-1,o.z,true);spawn_(r,o.card,o.team,o.x+1,o.z,true)}}
function megaPulse_(r,team,x,z,dm,rad,now,skip=null){for(const o of r.units.slice())if(r.status==='play'&&o!==skip&&o.team!==team&&o.hp>0&&o.drop<=0&&Math.hypot(o.x-x,o.z-z)<=rad)score_(r,o,dm,now);}
function effect_(r,role,team,src,tg,dm,now){score_(r,tg,dm,now);if(role==='MegaKnight')megaPulse_(r,team,tg.x,tg.z,dm,1.3,now,tg);if(role==='Frost'&&!tg.isT)tg.slow=3;if(role==='Pyro'){if(r.zones.length<80)r.zones.push({team,x:tg.x,z:tg.z,damage:dm*.45,life:3.2,next:.2});return}let n=role==='Lightning'?2:Infinity;const rad={Lightning:3.2,Wizard:1.8,Bomber:2.3,Valk:2}[role]||0,mul={Lightning:.7,Wizard:.6,Bomber:.7,Valk:.8}[role]||0;if(rad&&r.status==='play')for(const o of r.units)if(n>0&&o!==tg&&o.team!==team&&o.hp>0&&distance_(role==='Valk'?src:tg,o)<rad){score_(r,o,dm*mul,now);n--}}
function sendScore_(r,role,team,src,tg,dm,now){if(((SRANGE[role]||0)>2||role==='station')&&r.shots.length<160){const speed={Archer:18,Sniper:30,Lightning:20,Bomber:9}[role]||12;r.shots.push({role,team,target:tg.isT?r.towers.indexOf(tg):tg.id,isT:!!tg.isT,x:src.x,z:src.z,damage:dm,speed});}else effect_(r,role,team,src,tg,dm,now);}
function decide_(r){if(r.crowns[0]!==r.crowns[1])return r.crowns[0]>r.crowns[1]?0:1;const sums=[0,0];for(const t of r.towers)sums[t.team]+=t.hp;return sums[0]===sums[1]?-1:sums[0]>sums[1]?0:1;}
function step_(r,dt,now){r.remaining-=dt;if(r.remaining<=0){if(!r.overtime&&r.crowns[0]===r.crowns[1]){r.overtime=true;r.remaining+=60}else{r.remaining=0;finish_(r,decide_(r),now);return}}
 for(const p of r.players)p.energy=Math.min(10,p.energy+dt*(r.remaining<60||r.overtime?1.2:.6));
 for(const u of r.units.slice()){if(r.status!=='play')break;if(u.hp<=0)continue;const c=CARD_STATS[u.card],role=c.role,pk=c.perk,range=SRANGE[role]||1.5;if(u.drop>0){u.drop-=dt;if(u.drop<=0&&role==='MegaKnight')megaPulse_(r,u.team,u.x,u.z,430,2.2,now);continue}u.jumpCd=(u.jumpCd||0)-dt;u.slow-=dt;u.shield-=dt;u.zone-=dt;
 if(role==='Guard'||role==='Support')for(const o of r.units)if(o!==u&&o.team===u.team&&o.hp>0&&distance_(u,o)<(role==='Guard'?3.2:3.5)){if(role==='Guard')o.shield=.3;else o.hp=Math.min(o.max,o.hp+22*dt)}
 let tg=null,best=Math.max(5.2,range+.8);if(!['Tank','Giant','Jumper','Golem','RoyalHogs'].includes(role))for(const o of r.units)if(o.team!==u.team&&o.hp>0&&o.drop<=0){const d=distance_(u,o);if(d<best){best=d;tg=o}}
 if(!tg){best=Infinity;let main=null;for(const o of r.towers)if(o.team!==u.team&&o.hp>0){if(o.king){main=o;continue}const d=distance_(u,o);if(d<best){best=d;tg=o}}if(!tg)tg=main}if(!tg)continue;
 let dx=tg.x-u.x,dz=tg.z-u.z,d=Math.hypot(dx,dz)-(tg.isT?tg.r:.5);if(role==='MegaKnight'&&u.jumpCd<=0&&Math.hypot(dx,dz)>=3.5&&Math.hypot(dx,dz)<=5&&u.z*tg.z>0&&d>range){const l=Math.hypot(dx,dz),travel=Math.max(0,l-(tg.isT?tg.r:.5)-1);u.x+=dx/l*travel;u.z+=dz/l*travel;u.yaw=Math.atan2(dx,dz);u.jumpCd=3;u.cd=SRATE[role];score_(r,tg,537,now);megaPulse_(r,u.team,tg.x,tg.z,537,2.2,now,tg);continue}if(d>range){let gx=tg.x,gz=tg.z;if(!['Jumper','RoyalHogs'].includes(role)&&u.z*tg.z<0&&Math.abs(u.z)>1.3){gx=u.x<0?-3.5:3.5;gz=0}dx=gx-u.x;dz=gz-u.z;const l=Math.hypot(dx,dz)||1,sp=SSPEED[c.speed]*(pk==='Quick'?1.25:1)*(u.slow>0?.5:1)*dt;u.x+=dx/l*sp;u.z+=dz/l*sp;u.yaw=Math.atan2(dx,dz)}else{u.yaw=Math.atan2(dx,dz);u.cd-=dt;if(u.cd<=0){u.cd=(SRATE[role]||1)*(pk==='Rapid'?.75:1);let dm=c.damage*(u.mini&&role!=='RoyalHogs'?.7:1)*(pk==='Heavy'?1.25:1)*(pk==='Crit'&&Math.random()<.2?2:1);if(u.first&&role==='Ninja'){dm*=2.5;u.first=false}if(pk==='Vampire')u.hp=Math.min(u.max,u.hp+dm*.3);sendScore_(r,role,u.team,u,tg,dm,now);}}
 if(!['Jumper','RoyalHogs'].includes(role)&&Math.abs(u.z)<1.1)u.x+=((u.x<0?-3.5:3.5)-u.x)*Math.min(1,dt*8);for(const o of r.units)if(o!==u&&o.hp>0){const x=u.x-o.x,z=u.z-o.z,dd=Math.hypot(x,z);if(dd>0&&dd<.9){u.x+=x/dd*dt*2;u.z+=z/dd*dt*2}}u.x=Math.max(-6.6,Math.min(6.6,u.x));}
 for(const T of r.towers)if(r.status==='play'&&T.hp>0&&T.on){T.cd-=dt;let target=null,best=6.5;for(const u of r.units)if(u.team!==T.team&&u.hp>0&&u.drop<=0){let d=distance_(T,u);if(d<best){best=d;target=u}}if(target&&T.cd<=0){T.cd=.95;sendScore_(r,'station',T.team,T,target,T.king?110:90,now)}}for(let i=r.shots.length-1;i>=0;i--){if(r.status!=='play')break;const q=r.shots[i],tg=q.isT?r.towers[q.target]:r.units.find(u=>u.id===q.target);if(!tg||tg.hp<=0){r.shots.splice(i,1);continue}const dx=tg.x-q.x,dz=tg.z-q.z,d=Math.hypot(dx,dz);if(d<=q.speed*dt+.6){effect_(r,q.role,q.team,q,tg,q.damage,now);r.shots.splice(i,1)}else{q.x+=dx/d*q.speed*dt;q.z+=dz/d*q.speed*dt}}for(let i=r.zones.length-1;i>=0;i--){if(r.status!=='play')break;const q=r.zones[i];q.life-=dt;q.next-=dt;if(q.next<=0){q.next=.5;for(const o of r.units)if(o.team!==q.team&&o.hp>0&&distance_(q,o)<1.9)score_(r,o,q.damage,now)}if(q.life<=0)r.zones.splice(i,1)}r.units=r.units.filter(u=>u.hp>0);}
function advance_(r,now){if(r.status==='waiting'&&now-r.created>WAIT_LIMIT){r.status='cancelled';return}if(r.status!=='play')return;if(r.players.every(p=>now-p.seen>IDLE_LIMIT)){r.status='cancelled';return}if(r.players.some(p=>now-p.seen>IDLE_LIMIT)){finish_(r,r.players[0].seen<r.players[1].seen?1:0,now);return}let elapsed=Math.max(0,(now-r.last)/1000);if(elapsed>20){r.status='cancelled';return}while(elapsed>.00001&&r.status==='play'){let dt=Math.min(.1,elapsed);step_(r,dt,now);elapsed-=dt}r.last=now;}
function view_(r,i){let p=r.players[i];return {code:r.code,status:r.status,ranked:r.ranked,me:i,opponent:r.players[1-i]?.alias||'',energy:p.energy,hand:p.hand,next:p.queue[0],remaining:r.remaining||0,overtime:!!r.overtime,crowns:r.crowns||[0,0],towers:r.towers||[],units:(r.units||[]).map(u=>({id:u.id,card:u.card,team:u.team,x:u.x,z:u.z,mini:u.mini,hp:u.hp,max:u.max,yaw:u.yaw})),winner:r.winner??null};}
function rankings_(rooms,p,profiles){const m={};const entries=rooms.filter(r=>r.status==='finished'&&r.ranked).sort((a,b)=>a.ended-b.ended||a.code.localeCompare(b.code));for(const r of entries)for(let i=0;i<2;i++){let x=r.players[i],a=m[x.id]||(m[x.id]={id:x.id,alias:x.alias,trophies:0,wins:0,losses:0,draws:0});if(r.winner===-1)a.draws++;else if(r.winner===i){a.wins++;a.trophies+=30}else{a.losses++;a.trophies=Math.max(0,a.trophies-20)}}for(const x of profiles||[]){if(m[x.id])m[x.id].alias=x.alias;else if(x.customAlias)m[x.id]={id:x.id,alias:x.alias,trophies:0,wins:0,losses:0,draws:0};}if(m[p.id])m[p.id].alias=p.alias;const strip=a=>({alias:a.alias,trophies:a.trophies,wins:a.wins,losses:a.losses,draws:a.draws});return {me:strip(m[p.id]||{alias:p.alias,trophies:0,wins:0,losses:0,draws:0}),top:Object.values(m).sort((a,b)=>b.trophies-a.trophies||b.wins-a.wins||a.alias.localeCompare(b.alias)).slice(0,50).map(strip)};}

// Queue state lives in the existing private Players sheet; no database migration.
const SEARCH_TTL=30000,SEARCH_MAX=600000;
function range_(ms){return ms>=60000?Infinity:150+150*Math.floor(Math.max(0,ms)/10000);}
function queued_(p,now){const q=p.search;return !!(q&&!q.code&&now-q.seen<SEARCH_TTL&&now-q.since<SEARCH_MAX);}
function searchReply_(p,now){return {status:'searching',waited:Math.floor((now-p.search.since)/1000),range:Math.min(999999,range_(now-p.search.since)),trophies:p.search.trophies};}
function queueRpc_(action,a,p,ps,rs,now){
 check_(typeof a.searchId==='string'&&/^[a-f0-9]{32}$/i.test(a.searchId),'Invalid search ID');
 const own=get_(ps,p.id);let q=p.search;
 if(q&&q.id===a.searchId&&q.code){const f=get_(rs,q.code);check_(f,'Match not found');const i=f.v.players.findIndex(x=>x.id===p.id);check_(i>=0,'Not a member');return view_(f.v,i);}
 if(action==='cancelSearch'){if(q&&q.id===a.searchId){delete p.search;put_(ps,p.id,p,own.row);}return {status:'cancelled'};}
 if(q&&q.id!==a.searchId&&q.code){const old=get_(rs,q.code);check_(!old||old.v.status!=='play'||now-old.v.last>90000,'Finish your current match first');}
 if(!q||q.id!==a.searchId){check_(!queued_(p,now),'Already searching in another tab');const rooms=all_(rs);check_(!rooms.some(r=>r.status==='play'&&now-r.last<90000&&r.players.some(x=>x.id===p.id)),'Finish your current match first');q=p.search={id:a.searchId,deck:deck_(a.deck),since:now,seen:now,trophies:rankings_(rooms,p).me.trophies};}
 if(now-q.since>=SEARCH_MAX){delete p.search;put_(ps,p.id,p,own.row);return {status:'cancelled'};}
 q.seen=now;
 const other=all_(ps).filter(x=>x.id!==p.id&&queued_(x,now)&&Math.abs(x.search.trophies-q.trophies)<=Math.min(range_(now-q.since),range_(now-x.search.since))).sort((x,y)=>x.search.since-y.search.since||x.id.localeCompare(y.id))[0];
 if(!other){put_(ps,p.id,p,own.row);return searchReply_(p,now);}
 check_(rs.getLastRow()<ROOM_LIMIT,'Pilot room limit reached');let code;do{code=uuid_().slice(0,8).toUpperCase()}while(get_(rs,code));
 const r={code,ranked:true,matchmaking:true,status:'waiting',created:now,players:[member_(other,other.search.deck,now),member_(p,q.deck,now)]};begin_(r,now);
 put_(rs,code,r);other.search.code=code;q.code=code;put_(ps,other.id,other,get_(ps,other.id).row);put_(ps,p.id,p,own.row);return view_(r,1);
}


// Existing player records are extended in place; room history and credentials are unchanged.
function profileView_(p){return {alias:p.alias,customAlias:!!p.customAlias,decks:p.decks||null,activeSlot:p.activeSlot||0};}
function profileRpc_(action,a,p,ps,now){
 const own=get_(ps,p.id);
 if(action==='rename'){
  check_(typeof a.alias==='string','Enter a nickname');
  const alias=a.alias.trim();
  check_(/^[A-Za-z0-9_]{3,18}$/.test(alias),'Use 3–18 letters, numbers or underscores.');
  check_(!/^eagle-/i.test(alias),'Choose a different nickname');
  check_(!all_(ps).some(x=>x.id!==p.id&&String(x.alias).toLowerCase()===alias.toLowerCase()),'That username is already taken.');
  p.alias=alias;p.customAlias=true;
 }else if(action==='saveDecks'){
  check_(Array.isArray(a.decks)&&a.decks.length===3,'Invalid deck slots');
  check_(Number.isInteger(a.activeSlot)&&a.activeSlot>=0&&a.activeSlot<3,'Invalid active slot');
  p.decks=a.decks.map(d=>d===null?null:deck_(d));
  check_(p.decks[a.activeSlot]!==null,'Select a complete deck');p.activeSlot=a.activeSlot;
 }
 put_(ps,p.id,p,own.row);return profileView_(p);
}

function onlineRpc(action,a){a=a||{};const lock=LockService.getScriptLock();check_(lock.tryLock(8000),'Server busy; retry');try{const [ps,rs]=sheets_(),now=Date.now();if(action==='register'){check_(ps.getLastRow()<PLAYER_LIMIT,'Pilot profile limit reached');const p={id:uuid_(),token:uuid_()+uuid_(),alias:'Eagle-'+uuid_().slice(0,8).toUpperCase()};put_(ps,p.id,p);return p}const p=auth_(ps,a);if(action==='wsTicket'||action==='wsResult')return wsRpc_(action,a,p,ps,rs,now);if(action==='profile')return profileView_(p);if(action==='rename'||action==='saveDecks')return profileRpc_(action,a,p,ps,now);if(action==='ranks')return rankings_(all_(rs),p,all_(ps));if(['queue','cancelSearch','create','join','poll','deploy','leave'].includes(action))throw Error('Use the WebSocket game for live matches.');if(action==='queue'||action==='cancelSearch')return queueRpc_(action,a,p,ps,rs,now);
 if(action==='create'){check_(!queued_(p,now),'Cancel matchmaking first');check_(rs.getLastRow()<ROOM_LIMIT,'Pilot room limit reached');let code;do{code=uuid_().slice(0,8).toUpperCase()}while(get_(rs,code));let r={code,ranked:a.ranked===true,status:'waiting',created:now,players:[member_(p,a.deck,now)]};put_(rs,code,r);return view_(r,0)}
 check_(typeof a.code==='string'&&/^[A-F0-9]{8}$/.test(a.code),'Enter the eight-character room code');const f=get_(rs,a.code);check_(f,'Room not found');let r=f.v,i=r.players.findIndex(x=>x.id===p.id);if(action==='join'&&i<0){check_(!queued_(p,now),'Cancel matchmaking first');check_(r.status==='waiting'&&now-r.created<WAIT_LIMIT,'Room is not available');r.players.push(member_(p,a.deck,now));r.players[0].seen=now;begin_(r,now);put_(rs,r.code,r,f.row);return view_(r,1)}check_(i>=0,'Not a member of this room');
 advance_(r,now);r.players[i].seen=now;
 if(action==='leave'){if(r.status==='waiting')r.status='cancelled';else if(r.status==='play')finish_(r,1-i,now)}else if(action==='deploy'&&r.status==='play'){const m=r.players[i],c=CARD_STATS[a.card];check_(Number.isInteger(a.card)&&m.hand.includes(a.card)&&c&&m.energy>=c.cost,'Card unavailable or not enough elixir');const x=a.x,z=a.z,sign=i===0?1:-1;check_(typeof x==='number'&&typeof z==='number'&&Number.isFinite(x)&&Number.isFinite(z)&&Math.abs(x)<=6.4&&z*sign<=12,'Invalid placement');const foe=r.towers.find(T=>T.team!==i&&!T.king&&Math.sign(T.x)===Math.sign(x||1));check_(z*sign>=(foe&&foe.hp<=0?-5.5:1.8),'Deploy on your half');const n={RoyalHogs:4,Skeleton:5,Archer:2,Barb:3,Swarm:3}[c.role]||1;check_(r.units.length+n<=UNIT_LIMIT,'Arena is full');m.energy-=c.cost;m.hand[m.hand.indexOf(a.card)]=m.queue.shift();m.queue.push(a.card);for(let j=0;j<n;j++)spawn_(r,a.card,i,Math.max(-6.6,Math.min(6.6,x+(j-(n-1)/2)*1.1)),z+(n>1?(j%2)*.5*sign:0),n>1)}else check_(['poll','join','deploy'].includes(action),'Unknown request');put_(rs,r.code,r,f.row);return view_(r,i);
 }finally{try{SpreadsheetApp.flush();}finally{lock.releaseLock();}}}

function wsSecret_(){const s=PropertiesService.getScriptProperties().getProperty('IKE_WS_SECRET');check_(s&&s.length>=32,'Owner must set IKE_WS_SECRET in Project Settings.');return s;}
function wsB64_(bytes){return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/,'');}
function wsSign_(obj){const data=wsB64_(Utilities.newBlob(JSON.stringify(obj)).getBytes());return data+'.'+wsB64_(Utilities.computeHmacSha256Signature(data,wsSecret_()));}
function wsRead_(ticket){check_(typeof ticket==='string'&&ticket.length<4096,'Invalid match receipt');const a=ticket.split('.');check_(a.length===2,'Invalid receipt');const expected=wsB64_(Utilities.computeHmacSha256Signature(a[0],wsSecret_()));let diff=expected.length^a[1].length;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^(a[1].charCodeAt(i)||0);check_(diff===0,'Invalid receipt signature');return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(a[0]+"=".repeat((4-a[0].length%4)%4))).getDataAsString());}
function wsRpc_(action,a,p,ps,rs,now){
 if(action==='wsTicket'){const trophies=rankings_(all_(rs),p).me.trophies;return {ticket:wsSign_({type:'ticket',id:p.id,alias:p.alias,trophies,exp:now+120000})};}
 const q=wsRead_(a.receipt);check_(q.type==='result'&&Number.isFinite(q.ended)&&q.ended<=now+60000&&q.ended>now-86400000&&/^[A-F0-9]{8}$/.test(q.code)&&Array.isArray(q.players)&&q.players.length===2&&q.players.every(x=>x&&/^[a-f0-9]{32}$/.test(x.id)&&typeof x.alias==='string')&&q.players[0].id!==q.players[1].id&&q.players.some(x=>x.id===p.id)&&[-1,0,1].includes(q.winner),'Invalid or expired match receipt');
 check_(q.players.every(x=>get_(ps,x.id)),'Unknown player');const old=get_(rs,q.code);if(old){check_(old.v.wsReceipt===a.receipt,'Match ID already used');return {saved:true};}
 put_(rs,q.code,{code:q.code,status:'finished',ranked:true,players:q.players,winner:q.winner,ended:q.ended,wsReceipt:a.receipt});return {saved:true};
}
