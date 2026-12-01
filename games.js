/* Игры с друзьями (Manasenger Pro): Уно, Дурак подкидной, Бункер.
   The server keeps every room and checks every move: the rules are the original ones, a client can't cheat.
   Rooms live in memory (a restart of the server ends the games in progress). */
'use strict';
const crypto=require('crypto');

module.exports=function games(ctx){
const {API,E,need,sendTo,pushTo,DB,isPro,canAdm,now}=ctx;
const ROOMS=new Map();            /* id -> room */
const WHERE=new Map();            /* uid -> room id */
const rnd=n=>crypto.randomInt(n);
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const pick=a=>a[rnd(a.length)];
/* bots: players that exist only in a room (bots.js thinks for them) */
const BOTS=new Map();               /* bot id -> {name,lvl} */
const isBot=uid=>typeof uid==='string'&&uid.startsWith('bot:');
const nm=uid=>(DB.users[uid]||BOTS.get(uid)||{}).name||'Игрок';
const humans=r=>r.players.filter(p=>!isBot(p));
const CODE='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newId=()=>{let s;do{s=Array.from({length:5},()=>CODE[rnd(CODE.length)]).join('')}while(ROOMS.has(s));return s};

const KINDS={
  uno:{n:'Уно',min:2,max:10},
  durak:{n:'Дурак',min:2,max:6},
  bunker:{n:'Бункер',min:4,max:16},
};

function log(r,t){r.log.push({t,ts:now()});if(r.log.length>40)r.log.splice(0,r.log.length-40)}
function seatOut(r,uid){if(isBot(uid)){const b=BOTS.get(uid)||{};return {id:uid,name:b.name||'Бот',avatar:'',color:'#7b8bff',online:true,bot:true,lvl:b.lvl||'normal',elo:b.elo||undefined}}
  const u=DB.users[uid]||{};return {id:uid,name:u.name||'Игрок',avatar:u.avatar||'',color:u.color||'#5b8cff',online:!!(ctx.ONLINE&&ctx.ONLINE.has(uid))}}
function view(r,uid){
  const o={id:r.id,kind:r.kind,name:KINDS[r.kind].n,host:r.host,st:r.st,players:r.players.map(p=>seatOut(r,p)),min:KINDS[r.kind].min,max:KINDS[r.kind].max,log:r.log.slice(-8),me:uid,dl:r.dl||null,now:now(),wins:r.wins||{},canBot:!!(BOTAI&&BOTAI.KINDS.has(r.kind))};
  if(r.st!=='lobby'&&r.g)Object.assign(o,{g:VIEW[r.kind](r,uid)});
  return o;
}
function push(r){if(r.st==='end'&&!r.counted&&r.g){r.counted=1;r.wins=r.wins||{};const W=winners(r);for(const p of W)r.wins[p]=(r.wins[p]||0)+1;statCount(r,W)}
  deadline(r);for(const p of r.players)if(!isBot(p))sendTo(p,{t:'game',g:view(r,p)});r.ts=now();save();botKick(r)}
/* rooms are kept in the database: a restart or an update of the server doesn't end the games */
function save(){clearTimeout(save.t);save.t=setTimeout(()=>{try{ctx.DB.opts.games={rooms:[...ROOMS.values()]};ctx.mark('o:games')}catch(e){console.error('[games]',e.message)}},1200)}
function restore(){try{const L=(ctx.DB.opts.games&&ctx.DB.opts.games.rooms)||[];for(const r of L){if(!r||!r.id||!KINDS[r.kind]||!Array.isArray(r.players))continue;ROOMS.set(r.id,r);for(const p of r.players)if(isBot(p))BOTS.set(p,(r.bots||{})[p]||{name:'Бот',lvl:'normal'});else WHERE.set(p,r.id);setTimeout(()=>botKick(r),3000)}
  if(L.length)console.log(`  Игры: восстановлено комнат — ${ROOMS.size}`)}catch(e){console.error('[games]',e.message)}}
function roomOf(id,u){const r=ROOMS.get(String(id||'').toUpperCase());if(!r)throw E(404,'Игра не найдена — возможно, она уже закончилась');if(u&&!r.players.includes(u.id))throw E(403,'Вы не в этой игре');return r}
function leaveAll(uid){const id=WHERE.get(uid);if(!id)return;const r=ROOMS.get(id);WHERE.delete(uid);if(r)drop(r,uid,'вышел(а) из игры')}
function drop(r,uid,why){
  if(!r.players.includes(uid))return;
  r.players=r.players.filter(p=>p!==uid);WHERE.delete(uid);if(isBot(uid)){BOTS.delete(uid);if(r.bots)delete r.bots[uid]}
  /* only bots left — the room closes */
  if(!humans(r).length){for(const p of r.players)BOTS.delete(p);ROOMS.delete(r.id);save();return}
  if(r.host===uid)r.host=humans(r)[0];
  log(r,nm(uid)+' '+why);
  if(r.st==='play'&&LEAVE[r.kind])LEAVE[r.kind](r,uid);
  push(r);
}
/* forgotten rooms are cleaned: an hour after the end, three hours without moves */
setInterval(()=>{const t=now();for(const r of ROOMS.values())if((r.st==='end'&&t-r.ts>36e5)||t-r.ts>3*36e5){for(const p of r.players)WHERE.delete(p);ROOMS.delete(r.id);save()}},10*60e3).unref();

/* =====================================================================
   УНО — official rules: 108 cards, 7 each, match the colour, number or symbol,
   Skip, Reverse (works as Skip for two), Draw Two, Wild, Wild Draw Four with the challenge,
   «УНО!» with one card left (caught — draws 2), points to 500.
   ===================================================================== */
const UNO_C=['r','y','g','b'];
function unoDeck(){const d=[];let k=0;const add=(c,v)=>d.push({id:'u'+(k++),c,v});
  for(const c of UNO_C){add(c,'0');for(let i=0;i<2;i++){for(let n=1;n<=9;n++)add(c,String(n));add(c,'s');add(c,'r');add(c,'d2')}}
  for(let i=0;i<4;i++){add('w','w');add('w','w4')}return shuffle(d)}
const unoPts=c=>/^\d$/.test(c.v)?+c.v:(c.v==='w'||c.v==='w4')?50:20;
const unoName=c=>({r:'красная',y:'жёлтая',g:'зелёная',b:'синяя',w:''}[c.c]+' '+({s:'«Пропуск»',r:'«Разворот»',d2:'«+2»',w:'«Выбор цвета»',w4:'«+4»'}[c.v]||c.v)).trim();
const COLN={r:'красный',y:'жёлтый',g:'зелёный',b:'синий'};
function unoDraw(g,uid,n){const got=[];for(let i=0;i<n;i++){if(!g.deck.length){const top=g.pile.pop();g.deck=shuffle(g.pile.map(c=>c.c==='w'?Object.assign({},c,{pick:undefined}):c));g.pile=[top]}if(!g.deck.length)break;const c=g.deck.pop();g.hands[uid].push(c);got.push(c)}
  if(g.hands[uid].length>1)g.uno[uid]=false;return got}
const unoNext=(g,k=1)=>{const n=g.order.length;return ((g.cur+g.dir*k)%n+n)%n};
function unoPlayable(g,c){const top=g.pile[g.pile.length-1];return c.c==='w'||c.c===g.color||c.v===top.v}
function unoRound(r){
  const g=r.g;g.deck=unoDeck();g.pile=[];g.hands={};g.uno={};g.dir=1;g.pend=null;g.drew=null;g.catch=null;g.needColor=null;g.roundWin=null;g.last=null;
  g.dealer=(g.dealer==null?rnd(g.order.length):(g.dealer+1)%g.order.length);
  for(const p of g.order){g.hands[p]=[];g.uno[p]=false}
  for(let i=0;i<7;i++)for(const p of g.order)g.hands[p].push(g.deck.pop());
  let top=g.deck.pop();while(top.v==='w4'){g.deck.unshift(top);shuffle(g.deck);top=g.deck.pop()}  /* a Wild Draw Four can't start the game */
  g.pile.push(top);g.color=top.c==='w'?null:top.c;g.cur=g.dealer;g.cur=unoNext(g);  /* the player left of the dealer starts */
  const first=g.order[g.cur];
  if(top.v==='s'){log(r,`Первая карта «Пропуск» — ${nm(first)} пропускает ход`);g.cur=unoNext(g)}
  else if(top.v==='r'){g.dir=-1;g.cur=g.dealer;if(g.order.length===2)g.cur=unoNext(g,1);log(r,'Первая карта «Разворот» — играем в другую сторону')}
  else if(top.v==='d2'){unoDraw(g,first,2);log(r,`Первая карта «+2» — ${nm(first)} берёт 2 и пропускает ход`);g.cur=unoNext(g)}
  else if(top.v==='w'){g.needColor=first;log(r,`Первая карта «Выбор цвета» — ${nm(first)} выбирает цвет`)}
  g.round=(g.round||0)+1;
}
function unoEnd(r,uid){
  const g=r.g;let pts=0;for(const p of g.order)if(p!==uid)for(const c of g.hands[p])pts+=unoPts(c);
  g.score[uid]=(g.score[uid]||0)+pts;g.roundWin={uid,pts};log(r,`🏆 ${nm(uid)} выигрывает раунд и получает ${pts} очков`);
  if(g.score[uid]>=g.goal){r.st='end';g.winner=uid;log(r,`👑 ${nm(uid)} набирает ${g.score[uid]} очков и побеждает!`)}
}
const UNO={
  start(r){r.g={order:shuffle(r.players.slice()),score:{},goal:500};for(const p of r.players)r.g.score[p]=0;unoRound(r);log(r,'Раунд 1. Раздали по 7 карт')},
  act(r,uid,b){
    const g=r.g,me=g.order.indexOf(uid);if(me<0)throw E(400,'Вы смотрите эту игру');const hand=g.hands[uid];const a=String(b.a||'');
    if(g.roundWin){if(a==='next'){if(uid!==r.host)throw E(403,'Следующий раунд начинает хозяин комнаты');unoRound(r);log(r,`Раунд ${g.round}`);return}throw E(400,'Раунд закончен')}
    if(a==='uno'){if(hand.length>2)throw E(400,'«УНО!» говорят, когда остаётся одна карта');g.uno[uid]=true;if(g.catch===uid)g.catch=null;log(r,`📣 ${nm(uid)}: «УНО!»`);return}
    if(a==='catch'){const t=String(b.t||'');if(g.catch!==t||t===uid)throw E(400,'Поздно — поймать уже нельзя');unoDraw(g,t,2);g.catch=null;log(r,`🫵 ${nm(uid)} поймал(а) ${nm(t)} без «УНО!» — +2 карты`);return}
    /* everything else is a move: only for whoever's turn it is (the colour after the first Wild — for the first player) */
    if(a==='color'){if(g.needColor!==uid)throw E(400,'Сейчас не нужно выбирать цвет');if(!UNO_C.includes(b.color))throw E(400,'Выберите цвет');g.color=b.color;g.needColor=null;log(r,`${nm(uid)} выбирает ${COLN[b.color]} цвет`);return}
    if(g.needColor)throw E(400,'Ждём выбор цвета');
    if(g.order[g.cur]!==uid)throw E(400,'Сейчас не ваш ход');
    if(g.catch&&g.catch!==uid)g.catch=null;   /* the next player started their turn: too late to catch */
    if(g.pend){
      if(a==='accept'){unoDraw(g,uid,4);log(r,`${nm(uid)} берёт 4 карты и пропускает ход`);g.pend=null;g.cur=unoNext(g);return}
      if(a==='challenge'){const P=g.pend;g.pend=null;
        if(P.guilty){unoDraw(g,P.from,4);log(r,`⚖️ ${nm(uid)} оспорил(а) «+4» и прав(а): у ${nm(P.from)} была карта цвета — он(а) берёт 4`)}
        else{unoDraw(g,uid,6);log(r,`⚖️ ${nm(uid)} оспорил(а) «+4», но «+4» было честным — берёт 6 и пропускает ход`);g.cur=unoNext(g)}return}
      throw E(400,'Примите «+4» или оспорьте');
    }
    if(a==='draw'){if(g.drew)throw E(400,'Вы уже взяли карту — сыграйте её или пасуйте');const [c]=unoDraw(g,uid,1);
      if(c&&unoPlayable(g,c)){g.drew=c.id;log(r,`${nm(uid)} берёт карту`)}else{log(r,`${nm(uid)} берёт карту и пропускает ход`);g.cur=unoNext(g)}return}
    if(a==='pass'){if(!g.drew)throw E(400,'Сначала возьмите карту');g.drew=null;log(r,`${nm(uid)} пасует`);g.cur=unoNext(g);return}
    if(a==='play'){
      const i=hand.findIndex(c=>c.id===b.card);if(i<0)throw E(400,'Нет такой карты');const c=hand[i];
      if(g.drew&&g.drew!==c.id)throw E(400,'После взятия можно сыграть только взятую карту');
      if(!unoPlayable(g,c))throw E(400,'Эту карту сейчас положить нельзя');
      if(c.c==='w'&&!UNO_C.includes(b.color))throw E(400,'Выберите цвет');
      const guilty=c.v==='w4'&&hand.some(x=>x!==c&&x.c===g.color);
      hand.splice(i,1);g.pile.push(Object.assign({},c,{pick:c.c==='w'?b.color:undefined}));g.drew=null;g.last={by:uid,card:c.id};
      if(c.c==='w')g.color=b.color;else g.color=c.c;
      log(r,`${nm(uid)}: ${unoName(c)}${c.c==='w'?' → '+COLN[b.color]:''}`);
      if(hand.length===1&&!g.uno[uid])g.catch=uid;else if(hand.length!==1)g.catch=null;
      const two=g.order.length===2;
      if(c.v==='r')g.dir*=-1;
      if(!hand.length){ /* the last card: Draw Two / Draw Four still hit the next player */
        if(c.v==='d2')unoDraw(g,g.order[unoNext(g)],2);if(c.v==='w4')unoDraw(g,g.order[unoNext(g)],4);
        unoEnd(r,uid);return}
      if(c.v==='s'||(c.v==='r'&&two))g.cur=unoNext(g,2);
      else if(c.v==='d2'){const t=g.order[unoNext(g)];unoDraw(g,t,2);log(r,`${nm(t)} берёт 2 и пропускает ход`);g.cur=unoNext(g,2)}
      else if(c.v==='w4'){g.cur=unoNext(g);g.pend={from:uid,to:g.order[g.cur],guilty}}
      else g.cur=unoNext(g);
      return}
    throw E(400,'Неизвестный ход');
  },
};
VIEW_UNO=(r,uid)=>{const g=r.g;const top=g.pile[g.pile.length-1];
  return {order:g.order,cur:g.order[g.cur],dir:g.dir,color:g.color,needColor:g.needColor,top,pile:g.pile.slice(-14),deck:g.deck.length,
    hand:g.hands[uid]||null,counts:Object.fromEntries(g.order.map(p=>[p,g.hands[p].length])),uno:g.uno,catch:g.catch,
    pend:g.pend&&{from:g.pend.from,to:g.pend.to},drew:g.order[g.cur]===uid?g.drew:null,last:g.last,score:g.score,goal:g.goal,round:g.round,roundWin:g.roundWin,winner:g.winner||null,
    reveal:g.roundWin?Object.fromEntries(g.order.map(p=>[p,g.hands[p]])):null}};
var VIEW_UNO;

/* =====================================================================
   ДУРАК ПОДКИДНОЙ — 36 cards (6…туз), 6 each, the trump is the bottom card of the talon.
   The first move is by whoever has the lowest trump. Everyone except the defender may throw in cards
   of ranks already on the table; at most 6 (5 in the first bout) and no more than the defender holds.
   «Беру» — the defender takes everything, «Бито» — the bout is over. Then refill to 6 (attacker first,
   defender last). Whoever is left with cards at the end is the дурак.
   ===================================================================== */
const SUITS=['s','c','d','h'];
const RANKN={6:'6',7:'7',8:'8',9:'9',10:'10',11:'валет',12:'дама',13:'король',14:'туз'};
const SUITN={s:'♠',c:'♣',d:'♦',h:'♥'};
const dName=c=>RANKN[c.r]+' '+SUITN[c.s];
function durDeck(){const d=[];for(const s of SUITS)for(let r=6;r<=14;r++)d.push({id:'d'+s+r,s,r});return shuffle(d)}
const beats=(g,a,d)=>(d.s===a.s&&d.r>a.r)||(d.s===g.trump&&a.s!==g.trump);
const inGame=g=>g.order.filter(p=>!g.out.includes(p));
function durNextFrom(g,uid,skip){const L=g.order,n=L.length;let i=L.indexOf(uid);for(let k=0;k<n;k++){i=(i+1)%n;const p=L[i];if(!g.out.includes(p)&&p!==skip)return p}return null}
function durLimit(g){return Math.min(g.first?5:6,g.defStart)}
function durBout(g,att){g.att=att;g.def=durNextFrom(g,att);g.table=[];g.took=false;g.passed=[];g.defStart=g.def?g.hands[g.def].length:0}
function durRefill(g){
  const seq=[g.att];let p=g.att;for(let k=0;k<g.order.length;k++){p=durNextFrom(g,p);if(!p||p===g.att)break;if(p!==g.def)seq.push(p)}
  if(g.def&&!seq.includes(g.def))seq.push(g.def);
  for(const q of seq)while(g.hands[q].length<6&&g.deck.length)g.hands[q].push(g.deck.pop());
}
function durAfter(r,took){
  const g=r.g;const prevAtt=g.att,prevDef=g.def;
  if(took){for(const x of g.table){g.hands[g.def].push(x.a);if(x.d)g.hands[g.def].push(x.d)}log(r,`${nm(g.def)} забирает ${g.table.reduce((n,x)=>n+(x.d?2:1),0)} карт`)}
  else{for(const x of g.table){g.bito.push(x.a);if(x.d)g.bito.push(x.d)}log(r,'Бито')}
  g.table=[];durRefill(g);g.first=false;
  if(!g.deck.length)for(const p of g.order)if(!g.out.includes(p)&&!g.hands[p].length){g.out.push(p);log(r,`🎉 ${nm(p)} вышел(а) из игры без карт`)}
  const left=inGame(g);
  if(left.length<=1){r.st='end';g.loser=left[0]||null;log(r,g.loser?`🃏 ${nm(g.loser)} — дурак!`:'Ничья — все вышли одновременно');return}
  /* the next attacker: after «Бито» — the defender; after «Беру» — the one after the defender */
  let next;if(took)next=durNextFrom(g,prevDef);else next=g.out.includes(prevDef)?durNextFrom(g,prevDef):prevDef;
  if(!next)next=left[0];durBout(g,next);
}
const DURAK={
  start(r){
    const g=r.g={order:shuffle(r.players.slice()),deck:durDeck(),hands:{},out:[],bito:[],first:true,loser:null};
    for(const p of g.order)g.hands[p]=[];for(let i=0;i<6;i++)for(const p of g.order)g.hands[p].push(g.deck.pop());
    g.trumpCard=g.deck[0];g.trump=g.trumpCard.s;  /* the bottom card of the talon, shown face up */
    let best=null,who=g.order[0];for(const p of g.order)for(const c of g.hands[p])if(c.s===g.trump&&(!best||c.r<best.r)){best=c;who=p}
    durBout(g,who);log(r,`Козырь — ${SUITN[g.trump]}. ${best?`Первым ходит ${nm(who)} (младший козырь ${dName(best)})`:`Первым ходит ${nm(who)}`}`);
  },
  act(r,uid,b){
    const g=r.g,a=String(b.a||'');if(!g.order.includes(uid)||g.out.includes(uid))throw E(400,'Вы уже не играете в этой партии');
    const hand=g.hands[uid];
    if(a==='attack'){
      if(uid===g.def)throw E(400,'Вы отбиваетесь');const i=hand.findIndex(c=>c.id===b.card);if(i<0)throw E(400,'Нет такой карты');const c=hand[i];
      if(!g.table.length){if(uid!==g.att)throw E(400,'Первым ходит '+nm(g.att))}
      else if(!g.table.some(x=>x.a.r===c.r||(x.d&&x.d.r===c.r)))throw E(400,'Подкидывать можно только карты тех достоинств, что уже на столе');
      if(g.table.length>=durLimit(g))throw E(400,'Больше подкидывать нельзя');
      const open=g.table.filter(x=>!x.d).length;if(!g.took&&open>=g.hands[g.def].length)throw E(400,'Отбивающемуся нечем будет отбиться');
      if(g.took&&g.table.length>=g.defStart)throw E(400,'Больше подкидывать нельзя');
      hand.splice(i,1);g.table.push({a:c,d:null,by:uid});g.passed=[];log(r,`${nm(uid)} ${g.table.length===1?'ходит':'подкидывает'} ${dName(c)}`);
      if(g.took&&!durCanAdd(g).length)durAfter(r,true);  /* nothing more can be added — the defender takes */
      return}
    if(a==='defend'){
      if(uid!==g.def)throw E(400,'Отбивается '+nm(g.def));if(g.took)throw E(400,'Вы уже берёте');
      const i=hand.findIndex(c=>c.id===b.card);if(i<0)throw E(400,'Нет такой карты');const c=hand[i];
      let k=b.on|0;if(!g.table[k]||g.table[k].d)k=g.table.findIndex(x=>!x.d&&beats(g,x.a,c));
      if(k<0||!g.table[k]||g.table[k].d)throw E(400,'Этой картой нечего бить');if(!beats(g,g.table[k].a,c))throw E(400,'Эта карта не бьёт '+dName(g.table[k].a));
      hand.splice(i,1);g.table[k].d=c;g.passed=[];log(r,`${nm(uid)} бьёт ${dName(g.table[k].a)} картой ${dName(c)}`);
      if(g.table.every(x=>x.d)&&(!hand.length||!durCanAdd(g).length))durAfter(r,false);  /* everything beaten and nothing to add — «бито» by itself */
      return}
    if(a==='take'){if(uid!==g.def)throw E(400,'Брать может только отбивающийся');if(!g.table.some(x=>!x.d))throw E(400,'Всё отбито');g.took=true;g.passed=[];log(r,`${nm(uid)}: «Беру»`);
      if(durCanAdd(g).length===0)durAfter(r,true);return}
    if(a==='pass'){if(uid===g.def)throw E(400,'Вы отбиваетесь');if(!g.table.length)throw E(400,'Сначала нужно сходить');
      if(!g.took&&g.table.some(x=>!x.d))throw E(400,'Дождитесь, пока отобьются');
      if(!g.passed.includes(uid))g.passed.push(uid);log(r,`${nm(uid)}: «${g.took?'Пас':'Бито'}»`);
      const others=inGame(g).filter(p=>p!==g.def);if(others.every(p=>g.passed.includes(p)||!g.hands[p].length))durAfter(r,g.took);return}
    throw E(400,'Неизвестный ход');
  },
};
function durCanAdd(g){const ranks=new Set(g.table.flatMap(x=>[x.a.r].concat(x.d?[x.d.r]:[])));if(g.table.length>=durLimit(g))return [];
  return inGame(g).filter(p=>p!==g.def&&g.hands[p].some(c=>ranks.has(c.r)))}
VIEW_DURAK=(r,uid)=>{const g=r.g;return {order:g.order,att:g.att,def:g.def,trump:g.trump,trumpCard:g.deck.length?g.trumpCard:null,deck:g.deck.length,table:g.table,took:g.took,passed:g.passed,
  hand:g.hands[uid]||null,counts:Object.fromEntries(g.order.map(p=>[p,g.hands[p].length])),out:g.out,bito:g.bito.length,limit:durLimit(g),first:g.first,loser:g.loser===undefined?null:g.loser,
  reveal:r.st==='end'?g.hands:null}};
var VIEW_DURAK;
const DURAK_LEAVE=(r,uid)=>{const g=r.g;if(!g.out.includes(uid)){r.st='end';g.loser=null;log(r,'Партия остановлена: игрок вышел')}};

/* =====================================================================
   БУНКЕР — a catastrophe, a bunker with places for half of the players. Everyone gets a secret character:
   profession, biology, health, hobby, baggage, two facts, a phobia and a special condition card.
   Round 1: everybody reveals the profession. Every next round: one more card each, discussion, a vote —
   who doesn't get into the bunker. The game ends when the number of players equals the number of places.
   ===================================================================== */
const B={
  cat:[['Ядерная война','Мир охвачен ядерной зимой. Радиация на поверхности спадёт через несколько лет. Связи с другими убежищами нет.'],
    ['Пандемия','Неизвестный вирус выкосил большую часть человечества. Заражённые агрессивны, лекарства нет.'],
    ['Падение астероида','Огромный астероид упал в океан: цунами, землетрясения и пепел закрыли солнце.'],
    ['Восстание ИИ','Машины взяли под контроль энергосети и оружие. Люди прячутся под землёй.'],
    ['Глобальный потоп','Ледники растаяли, вода поднялась на сотни метров. Сухой осталась лишь малая часть суши.'],
    ['Извержение супервулкана','Йеллоустоун проснулся. Пепел и холод накрыли планету на годы.'],
    ['Нашествие пришельцев','Корабли пришельцев висят над городами. Тех, кто на поверхности, забирают.'],
    ['Зомби-апокалипсис','Мёртвые восстали. Города захвачены, выживших почти не осталось.'],
    ['Новый ледниковый период','Солнце ослабло, на поверхности −60 °C. Растения погибли.'],
    ['Солнечная вспышка','Мощнейшая вспышка сожгла всю электронику и озоновый слой. Днём выходить смертельно.']],
  stay:['8 месяцев','1 год','2 года','3 года','5 лет','10 лет'],
  size:['35 м²','60 м²','80 м²','120 м²','200 м²'],
  room:['Медпункт с запасом лекарств','Мастерская с инструментами','Гидропонная ферма','Библиотека','Оружейная комната','Радиостанция','Спортзал','Генератор с топливом на 3 года',
    'Водяная скважина и фильтры','Склад консервов','Лаборатория','Кладовая семян','Детская комната','Душ и прачечная','Сломанный вентилятор (надо чинить)','Кухня с плитой'],
  prof:['Врач-хирург','Медсестра','Инженер-электрик','Повар','Фермер','Учитель','Психолог','Программист','Военный','Полицейский','Сантехник','Строитель','Химик','Биолог','Ветеринар',
    'Пилот','Механик','Блогер','Юрист','Бухгалтер','Актёр','Музыкант','Священник','Пожарный','Охотник','Геолог','Стоматолог','Парикмахер','Дизайнер','Электрик','Водитель','Агроном',
    'Фармацевт','Спасатель МЧС','Сварщик','Плотник','Журналист','Тренер по фитнесу','Космонавт','Политик','Археолог','Швея','Пекарь','Радиоинженер','Слесарь','Студент','Пенсионер'],
  health:['Идеально здоров','Идеально здоров','Здоров','Здоров','Астма','Сахарный диабет','Плохое зрение','Аллергия на пыль','Мигрени','Бессонница','Глухота на одно ухо','Хромота',
    'Гипертония','Бесплодие','Беременность (3 месяца)','Депрессия','Клаустрофобия в лёгкой форме','Шизофрения в ремиссии','Рак в ранней стадии','Ожирение','Анемия','Эпилепсия','Сломана рука','Сильный иммунитет'],
  hobby:['Рыбалка','Охота','Садоводство','Шахматы','Кулинария','Вязание','Гитара','Йога','Бег','Чтение','Рисование','Видеоигры','Танцы','Туризм','Фотография','Стрельба','Бокс','Медитация',
    'Пение','Столярное дело','Ремонт техники','Выживание в лесу','Пчеловодство','Стендап','Астрономия','Оригами','Паркур','Карты и фокусы'],
  bag:['Аптечка','Набор инструментов','Мешок семян','Охотничье ружьё и патроны','Рация','Ноутбук','Палатка','Кошка','Собака','Гитара','Солнечная панель','Ящик консервов','Книга «Как выжить»',
    'Удочка','Топор','Противогаз','Канистра бензина','Набор для шитья','Фильтр для воды','Пакет конфет','Игральные карты','Бутылка виски','Детские игрушки','Микроскоп','Пистолет без патронов','Зажигалки (20 шт.)','Тёплая одежда'],
  fact:['Знает три языка','Был в тюрьме','Отлично стреляет','Умеет делать хирургические операции по видео','Боится темноты','Храпит','Умеет готовить из ничего','Служил в армии','Не умеет плавать',
    'Чемпион по шахматам','Сидел на строгой диете 10 лет','Знает азбуку Морзе','Умеет водить всё, что ездит','Аллергия на кошек','Был донором','Выиграл в лотерею','Ни разу не болел',
    'Знает, где ещё один бункер','Умеет шить','Прошёл курс выживания','Конфликтный человек','Лидер по натуре','Отличный рассказчик','Лунатик','Изучал ядерную физику','Ест за двоих'],
  phobia:['Клаустрофобия','Боязнь темноты','Боязнь пауков','Боязнь крови','Боязнь людей','Боязнь высоты','Боязнь микробов','Боязнь тишины','Боязнь змей','Нет фобий','Нет фобий'],
};
const SPECIALS={
  swapHealth:'Поменяйтесь картой «Здоровье» с любым игроком',
  swapBag:'Поменяйтесь картой «Багаж» с любым игроком',
  peek:'Откройте случайную закрытую карту любого игрока',
  double:'Ваш голос на ближайшем голосовании считается за два',
  immune:'Вас нельзя выгнать на ближайшем голосовании',
  newProf:'Смените свою профессию на случайную новую',
  heal:'Вылечите любого игрока: его здоровье — «Идеально здоров»',
};
const CATS=['prof','bio','health','hobby','bag','fact1','fact2','phobia'];
const CATN={prof:'Профессия',bio:'Биология',health:'Здоровье',hobby:'Хобби',bag:'Багаж',fact1:'Факт',fact2:'Факт',phobia:'Фобия'};
function bunkerPlan(n){const seats=Math.floor(n/2),need=n-seats,rounds=Math.max(1,Math.min(need,5)),k=Array(rounds).fill(Math.floor(need/rounds));
  for(let i=0;i<need%rounds;i++)k[rounds-1-i]++;return {seats,kicks:[0].concat(k)}}
function bunkerChar(used){const take=(list,key)=>{const free=list.filter(x=>!used[key].has(x));const v=pick(free.length?free:list);used[key].add(v);return v};
  const sex=pick(['Мужчина','Женщина']),age=18+rnd(58);
  return {prof:take(B.prof,'prof'),bio:`${sex}, ${age} ${age%10===1&&age!==11?'год':(age%10>=2&&age%10<=4&&(age<12||age>14))?'года':'лет'}${rnd(6)===0?', чайлдфри':''}`,
    health:take(B.health,'health'),hobby:take(B.hobby,'hobby'),bag:take(B.bag,'bag'),fact1:take(B.fact,'fact'),fact2:take(B.fact,'fact'),phobia:take(B.phobia,'phobia')}}
function bunkerVoteEnd(r){
  const g=r.g,tally={};for(const p of g.cand)tally[p]=0;
  for(const [v,t] of Object.entries(g.votes))if(tally[t]!=null)tally[t]+=(g.dbl[v]?2:1);
  const need=g.revote?g.revNeed:Math.min(g.kicksLeft,g.alive.length-g.seats);
  const list=Object.entries(tally).filter(([p])=>!g.immune[p]).sort((a,b)=>b[1]-a[1]);
  let kick=[];
  if(list.length&&need>0){
    const n=Math.min(need,list.length),cut=list[n-1][1];
    const sure=list.filter(x=>x[1]>cut).map(x=>x[0]),tied=list.filter(x=>x[1]===cut).map(x=>x[0]),slots=n-sure.length;
    if(tied.length>slots&&!g.revote){g.revote=true;g.keep=sure;g.revNeed=slots;g.cand=tied;g.votes={};
      log(r,`Голоса разделились: ${tied.map(nm).join(', ')}. Переголосование между ними`);return}
    if(tied.length>slots){shuffle(tied);log(r,'Снова ничья — решает жребий')}
    kick=sure.concat(tied.slice(0,slots));
  }
  kick=(g.keep||[]).concat(kick);
  g.lastVote=tally;
  for(const p of kick){g.alive=g.alive.filter(x=>x!==p);g.kicked.push(p);log(r,`🚪 ${nm(p)} не попадает в бункер`)}
  if(!kick.length)log(r,'Никто не выбыл');
  g.kicksLeft=Math.max(0,g.kicksLeft-kick.length);g.votes={};g.dbl={};g.immune={};g.revote=false;g.keep=null;g.revNeed=0;
  if(g.alive.length<=g.seats){r.st='end';g.phase='end';for(const p of r.players)for(const c of CATS)g.open[p][c]=true;log(r,`🛡 В бункер попадают: ${g.alive.map(nm).join(', ')}`);return}
  bunkerRound(r);
}
const votersLeft=g=>g.alive.filter(p=>!g.votes[p]&&g.cand.some(c=>c!==p));
function bunkerRound(r){const g=r.g;g.round++;g.phase='reveal';g.done=[];log(r,`Раунд ${g.round}: ${g.round===1?'все открывают профессию':'каждый открывает одну карту'}`)}
const BUNKER={
  start(r){
    const n=r.players.length,plan=bunkerPlan(n),used={prof:new Set(),health:new Set(),hobby:new Set(),bag:new Set(),fact:new Set(),phobia:new Set()};
    const cat=pick(B.cat),rooms=shuffle(B.room.slice()).slice(0,3);
    const g=r.g={cat:{n:cat[0],d:cat[1]},bunker:{size:pick(B.size),stay:pick(B.stay),rooms,food:pick(['на 6 месяцев','на 1 год','на 2 года','на 3 года'])},
      seats:plan.seats,kicks:plan.kicks,round:0,alive:r.players.slice(),kicked:[],chars:{},open:{},spec:{},specUsed:{},done:[],votes:{},dbl:{},immune:{},kicksLeft:0,cand:[],phase:'reveal'};
    const sp=Object.keys(SPECIALS);
    for(const p of r.players){g.chars[p]=bunkerChar(used);g.open[p]={};g.spec[p]=pick(sp);g.specUsed[p]=false}
    log(r,`☢️ Катастрофа: ${cat[0]}. Мест в бункере: ${plan.seats} из ${n}`);bunkerRound(r);
  },
  act(r,uid,b){
    const g=r.g,a=String(b.a||'');
    if(a==='reveal'){if(g.phase!=='reveal')throw E(400,'Сейчас не время открывать карты');if(!g.alive.includes(uid))throw E(400,'Вы уже не в игре');
      if(g.done.includes(uid))throw E(400,'В этом раунде вы уже открыли карту');const c=String(b.c||'');if(!CATS.includes(c))throw E(400,'Нет такой карты');
      if(g.round===1&&c!=='prof')throw E(400,'В первом раунде все открывают профессию');if(g.open[uid][c])throw E(400,'Эта карта уже открыта');
      g.open[uid][c]=true;g.done.push(uid);log(r,`${nm(uid)} — ${CATN[c]}: ${g.chars[uid][c]}`);
      if(g.alive.every(p=>g.done.includes(p))){g.phase='talk';log(r,g.kicks[g.round-1]?'💬 Обсуждение. Потом — голосование':'💬 Обсуждение')}return}
    if(a==='next'){if(uid!==r.host)throw E(403,'Дальше ведёт хозяин комнаты');
      if(g.phase==='reveal'){/* someone is slow: the host can move on */g.phase='talk';return}
      if(g.phase!=='talk')throw E(400,'Сейчас идёт голосование');
      const k=g.kicks[g.round-1]||0;if(k&&g.alive.length>g.seats){g.phase='vote';g.kicksLeft=k;g.cand=g.alive.slice();g.votes={};g.revote=false;log(r,`🗳 Голосование: выбываю${k>1?'т '+k+' игрока':'ет 1 игрок'}`)}
      else if(g.round>=g.kicks.length&&g.alive.length>g.seats){g.phase='vote';g.kicksLeft=g.alive.length-g.seats;g.cand=g.alive.slice();g.votes={};g.revote=false;log(r,'🗳 Финальное голосование')}
      else bunkerRound(r);return}
    if(a==='vote'){if(g.phase!=='vote')throw E(400,'Сейчас не голосование');if(!g.alive.includes(uid))throw E(400,'Голосуют только те, кто в игре');
      const t=String(b.t||'');if(t===uid)throw E(400,'За себя голосовать нельзя');if(!g.cand.includes(t))throw E(400,'Выберите игрока');
      g.votes[uid]=t;log(r,`🗳 ${nm(uid)} проголосовал(а)`);if(!votersLeft(g).length)bunkerVoteEnd(r);return}
    if(a==='endvote'){if(uid!==r.host)throw E(403,'Завершить голосование может хозяин комнаты');if(g.phase!=='vote')throw E(400,'Сейчас не голосование');bunkerVoteEnd(r);return}
    if(a==='special'){if(!g.alive.includes(uid))throw E(400,'Вы уже не в игре');if(g.specUsed[uid])throw E(400,'Особое условие уже использовано');
      const k=g.spec[uid],t=String(b.t||'');const T=()=>{if(!g.alive.includes(t)||t===uid)throw E(400,'Выберите другого игрока')};
      switch(k){
        case 'swapHealth':T();[g.chars[uid].health,g.chars[t].health]=[g.chars[t].health,g.chars[uid].health];g.open[uid].health=g.open[t].health=true;break;
        case 'swapBag':T();[g.chars[uid].bag,g.chars[t].bag]=[g.chars[t].bag,g.chars[uid].bag];g.open[uid].bag=g.open[t].bag=true;break;
        case 'peek':{T();const closed=CATS.filter(c=>!g.open[t][c]);if(!closed.length)throw E(400,'У него всё открыто');const c=pick(closed);g.open[t][c]=true;log(r,`${nm(t)} — ${CATN[c]}: ${g.chars[t][c]}`);break}
        case 'double':g.dbl[uid]=true;break;
        case 'immune':g.immune[uid]=true;break;
        case 'newProf':g.chars[uid].prof=pick(B.prof.filter(x=>x!==g.chars[uid].prof));g.open[uid].prof=true;break;
        case 'heal':if(!g.alive.includes(t))throw E(400,'Выберите игрока');g.chars[t].health='Идеально здоров';g.open[t].health=true;break;
      }
      g.specUsed[uid]=true;log(r,`✨ ${nm(uid)} использует особое условие: ${SPECIALS[k]}${t&&k!=='double'&&k!=='immune'&&k!=='newProf'?' → '+nm(t):''}`);return}
    throw E(400,'Неизвестный ход');
  },
};
VIEW_BUNKER=(r,uid)=>{const g=r.g;
  const people=r.players.map(p=>({id:p,alive:g.alive.includes(p),open:Object.fromEntries(CATS.filter(c=>g.open[p][c]||p===uid).map(c=>[c,g.chars[p][c]])),opened:CATS.filter(c=>g.open[p][c]),
    done:g.done.includes(p),voted:!!g.votes[p],spec:p===uid||g.specUsed[p]||r.st==='end'?{k:g.spec[p],t:SPECIALS[g.spec[p]],used:g.specUsed[p]}:null,immune:!!g.immune[p]}));
  return {cat:g.cat,bunker:g.bunker,seats:g.seats,round:g.round,phase:g.phase,people,cats:CATS,catn:CATN,kicked:g.kicked,alive:g.alive,
    myVote:g.votes[uid]||null,cand:g.phase==='vote'?g.cand:[],kicksNow:g.phase==='vote'?(g.revote?g.revNeed:g.kicksLeft):(g.kicks[g.round-1]||0),roundsLeft:Math.max(0,g.kicks.length-g.round),revote:!!g.revote,lastVote:g.lastVote||null,
    votes:r.st==='end'||g.phase!=='vote'?null:Object.keys(g.votes).length}};
var VIEW_BUNKER;
const BUNKER_LEAVE=(r,uid)=>{const g=r.g;if(g.alive.includes(uid)){g.alive=g.alive.filter(p=>p!==uid);g.kicked.push(uid);g.done=g.done.filter(p=>p!==uid);delete g.votes[uid];g.cand=g.cand.filter(p=>p!==uid)}
  if(g.alive.length<=g.seats){r.st='end';g.phase='end'}else if(g.phase==='reveal'&&g.alive.every(p=>g.done.includes(p)))g.phase='talk'};

const RULES={uno:UNO,durak:DURAK,bunker:BUNKER};
const MORE=require('./games2.js')({E,rnd,shuffle,pick,nm,log});Object.assign(KINDS,MORE.KINDS);Object.assign(RULES,MORE.RULES);
const VIEW={uno:(r,u)=>VIEW_UNO(r,u),durak:(r,u)=>VIEW_DURAK(r,u),bunker:(r,u)=>VIEW_BUNKER(r,u)};
const LEAVE={uno:(r,uid)=>{const g=r.g;const i=g.order.indexOf(uid);if(i<0)return;const curP=g.order[g.cur];g.order.splice(i,1);g.deck=shuffle(g.deck.concat(g.hands[uid]));delete g.hands[uid];
    if(g.pend&&(g.pend.to===uid||g.pend.from===uid))g.pend=null;if(g.catch===uid)g.catch=null;if(g.needColor===uid)g.needColor=g.order[0];
    if(g.order.length<2){r.st='end';g.winner=g.order[0]||null;return}const L=g.order.length;g.cur=curP===uid?(g.dir>0?i%L:(i-1+L)%L):g.order.indexOf(curP);g.drew=null},
  durak:DURAK_LEAVE,bunker:BUNKER_LEAVE};
Object.assign(VIEW,MORE.VIEW);Object.assign(LEAVE,MORE.LEAVE);
const BOTAI=require('./bots.js')({AI:MORE.AI,unoPlayable,beats,durCanAdd,durLimit,inGame});
/* a bot makes its move a moment after the table changes, one bot at a time, like a person would */
const BT=new Map(),BFAIL=new Map();
/* the chess bot thinks in its own thread (chessworker.js); if the thread can't start, it thinks here */
let CW=null,CWn=0;const CWQ=new Map();
function chessThink(g,uid,lvl,info){return new Promise(ok=>{
  try{if(!CW){const {Worker}=require('worker_threads');CW=new Worker(require('path').join(__dirname,'chessworker.js'));
      CW.on('message',m=>{const f=CWQ.get(m.id);if(f){CWQ.delete(m.id);f(m.a)}});CW.on('error',()=>{CW=null;for(const f of CWQ.values())f(null);CWQ.clear()});CW.unref()}
    const id=++CWn;CWQ.set(id,ok);CW.postMessage({id,g:JSON.parse(JSON.stringify(g)),uid,lvl,info});setTimeout(()=>{if(CWQ.has(id)){CWQ.delete(id);ok(null)}},8000)}
  catch(e){try{ok(BOTAI.BOT.chess({g},uid,lvl,info))}catch(x){ok(null)}}})}
function botKick(r){if(!BOTAI||r.st!=='play'||!r.g||!r.players.some(isBot)||!BOTAI.BOT[r.kind])return;clearTimeout(BT.get(r.id));
  const g=r.g,wait=r.kind==='liar'&&g.reveal?4500:r.kind==='chess'||r.kind==='checkers'?600+Math.random()*900:750+Math.random()*900;
  BT.set(r.id,setTimeout(()=>{BT.delete(r.id);if(ROOMS.get(r.id)!==r||r.st!=='play')return;
    if(r.kind==='liar'&&r.g.reveal){const b=r.players.find(isBot);try{RULES.liar.act(r,b,{a:'next'});push(r)}catch(e){}return}
    if(r.kind==='chess'){const g=r.g,b=r.players.filter(isBot).find(p=>g.p[g.turn]===p||(g.offer&&g.offer!==p));if(!b)return;const info=BOTS.get(b)||{},key=(g.hist||[]).length+':'+g.offer;
      chessThink(g,b,info.lvl||'normal',info).then(a=>{if(!a||ROOMS.get(r.id)!==r||r.st!=='play'||(r.g.hist||[]).length+':'+r.g.offer!==key)return;
        try{RULES.chess.act(r,b,a);push(r)}catch(e){console.error('[bots] chess',e.message)}});return}
    for(const b of shuffle(r.players.filter(isBot))){const info=BOTS.get(b)||{},lvl=info.lvl||'normal';let a=null;
      try{a=BOTAI.BOT[r.kind](r,b,lvl,info)}catch(e){console.error('[bots] think',r.kind,e.message)}
      if(!a)continue;const fk=r.id+b,n=BFAIL.get(fk)||0;if(n>=3)continue;
      try{RULES[r.kind].act(r,b,a);BFAIL.delete(fk);push(r);return}catch(e){BFAIL.set(fk,n+1);console.error('[bots] move',r.kind,JSON.stringify(a),e.message)}}
    /* nothing to do: wait for people (the turn timers still move for a bot that got stuck) */
    for(const k of BFAIL.keys())if(k.startsWith(r.id))BFAIL.delete(k)},wait).unref())}
/* ---------- turn timers (see games2.js): the server moves for whoever is too slow ---------- */
const TIMER=Object.assign({
  uno:r=>{const g=r.g;if(g.roundWin)return {who:[r.host],ms:25e3,run:()=>{if(r.st==='play')RULES.uno.act(r,r.host,{a:'next'})}};
    if(g.needColor)return {who:[g.needColor],ms:30e3,run:()=>RULES.uno.act(r,g.needColor,{a:'color',color:pick(UNO_C)})};
    const u=g.order[g.cur];if(g.pend&&g.pend.to===u)return {who:[u],ms:30e3,run:()=>RULES.uno.act(r,u,{a:'accept'})};
    return {who:[u],ms:40e3,run:()=>{log(r,`⏰ ${nm(u)} не успел(а)`);RULES.uno.act(r,u,{a:g.drew?'pass':'draw'});if(g.drew&&g.order[g.cur]===u)RULES.uno.act(r,u,{a:'pass'})}}},
  durak:r=>{const g=r.g,open=g.table.some(x=>!x.d);
    if(!g.table.length)return {who:[g.att],ms:40e3,run:()=>{const c=g.hands[g.att].slice().sort((a,b)=>(a.s===g.trump)-(b.s===g.trump)||a.r-b.r)[0];log(r,`⏰ ${nm(g.att)} не успел(а) — ход младшей картой`);DURAK.act(r,g.att,{a:'attack',card:c.id})}};
    if(open&&!g.took)return {who:[g.def],ms:45e3,run:()=>{log(r,`⏰ ${nm(g.def)} не успел(а) отбиться`);DURAK.act(r,g.def,{a:'take'})}};
    const w=inGame(g).filter(p=>p!==g.def&&!g.passed.includes(p)&&g.hands[p].length);return {who:w,ms:25e3,run:()=>{for(const p of w)if(r.st==='play'&&(g.took||!g.table.some(x=>!x.d)))try{DURAK.act(r,p,{a:'pass'})}catch(e){}}}},
  bunker:r=>{const g=r.g;
    if(g.phase==='reveal'){const w=g.alive.filter(p=>!g.done.includes(p));return {who:w,ms:90e3,run:()=>{for(const p of w){const c=g.round===1?'prof':CATS.find(c=>!g.open[p][c]);if(c&&g.phase==='reveal')try{BUNKER.act(r,p,{a:'reveal',c})}catch(e){}}if(g.phase==='reveal')g.phase='talk'}}}
    if(g.phase==='vote')return {who:votersLeft(g),ms:75e3,run:()=>bunkerVoteEnd(r)};
    if(g.phase==='talk')return {who:[r.host],ms:180e3,run:()=>BUNKER.act(r,r.host,{a:'next'})};return null},
},MORE.TIMER);
function deadline(r){r.dl=null;if(r.st!=='play'||!r.g||!TIMER[r.kind])return;try{const T=TIMER[r.kind](r);if(T)r.dl={at:now()+T.ms*(+(process.env.GAME_TIMER_SCALE||1)),who:T.who||[],ms:T.ms}}catch(e){}}
setInterval(()=>{const t=now();for(const r of ROOMS.values()){if(r.st!=='play'||!r.dl||t<r.dl.at)continue;
  try{const T=TIMER[r.kind](r);if(T)T.run()}catch(e){console.error('[games] timer',r.kind,e.message)}push(r)}},1000).unref();
/* who won: for the score of the room (it is kept while the room exists) */
function winners(r){const g=r.g||{};switch(r.kind){case 'uno':return g.winner?[g.winner]:[];case 'durak':return g.loser?r.players.filter(p=>p!==g.loser):[];
  case 'bunker':return g.alive||[];case 'mafia':return Object.keys(g.role||{}).filter(p=>(g.win==='maf')===(g.role[p]==='maf'||g.role[p]==='don'));
  case 'spy':return g.win==='spy'?[g.spy]:r.players.filter(p=>p!==g.spy);default:return g.win&&g.win!=='draw'&&g.win!=='town'&&g.win!=='maf'?[g.win]:[]}}


/* every finished game is counted for the people in it (Pro sees the numbers): played, won, against bots */
function statCount(r,W){const bots=r.players.some(isBot);for(const p of humans(r)){const u=DB.users[p];if(!u)continue;const st=u.gst=u.gst||{},k=st[r.kind]=st[r.kind]||{n:0,w:0,b:0};
  k.n++;if(W.includes(p))k.w++;if(bots&&W.includes(p))k.b++;try{ctx.mark('u:'+p)}catch(e){}}}
API['GET /api/game/stats']=(req,res,b,u)=>{need(u);if(!isPro(u))throw E(402,'Игровая статистика — в Manasenger Pro');const st=u.gst||{};
  return {list:Object.entries(st).filter(([k])=>KINDS[k]).map(([k,x])=>({kind:k,name:KINDS[k].n,n:x.n|0,w:x.w|0,b:x.b|0})).sort((a,b)=>b.n-a.n)}};
/* ---------- API ---------- */
API['POST /api/game/new']=(req,res,b,u)=>{need(u);const kind=String(b&&b.kind||'');if(!KINDS[kind])throw E(400,'Нет такой игры');
  if(!isPro(u))throw E(402,'Создавать игры можно с Manasenger Pro. Друзья присоединяются бесплатно');
  leaveAll(u.id);const r={id:newId(),kind,host:u.id,players:[u.id],st:'lobby',g:null,log:[],ts:now()};ROOMS.set(r.id,r);WHERE.set(u.id,r.id);save();
  log(r,`${u.name} создал(а) комнату «${KINDS[kind].n}»`);return view(r,u.id)};
API['POST /api/game/join']=(req,res,b,u)=>{need(u);const r=roomOf(b&&b.id);
  if(r.players.includes(u.id))return view(r,u.id);
  if(r.st!=='lobby')throw E(400,'Игра уже началась');if(r.players.length>=KINDS[r.kind].max)throw E(400,'Комната заполнена');
  leaveAll(u.id);r.players.push(u.id);WHERE.set(u.id,r.id);log(r,`${u.name} присоединяется`);push(r);return view(r,u.id)};
/* invitations you have not answered yet (kept 30 minutes): they are shown in «Игры», so a missed banner is not lost */
const INV=new Map();
API['POST /api/game/invites']=(req,res,b,u)=>{need(u);const L=(INV.get(u.id)||[]).filter(v=>{const r=ROOMS.get(v.id);return r&&r.st==='lobby'&&now()-v.ts<30*60e3&&!r.players.includes(u.id)});INV.set(u.id,L);
  return {list:L.map(v=>{const r=ROOMS.get(v.id);return {id:v.id,kind:v.kind,name:v.name,from:v.from,fromId:v.fromId,n:r.players.length,max:KINDS[r.kind].max}})}};
API['POST /api/game/get']=(req,res,b,u)=>{need(u);const id=b&&b.id||WHERE.get(u.id);if(!id)return {none:true};const r=ROOMS.get(String(id).toUpperCase());
  if(!r||!r.players.includes(u.id)){if(!b||!b.id)WHERE.delete(u.id);return {none:true}}return view(r,u.id)};
API['POST /api/game/leave']=(req,res,b,u)=>{need(u);const r=roomOf(b&&b.id,u);drop(r,u.id,'вышел(а) из игры');return {ok:true}};
API['POST /api/game/kick']=(req,res,b,u)=>{need(u);const r=roomOf(b&&b.id,u);if(r.host!==u.id&&!canAdm(u,'games'))throw E(403,'Убрать игрока может хозяин комнаты');
  const t=String(b.uid||'');if(t===u.id)throw E(400,'Себя убрать нельзя');if(!r.players.includes(t))throw E(404,'Нет такого игрока');
  drop(r,t,'убран(а) из комнаты');if(!isBot(t))sendTo(t,{t:'game',g:null,why:'Хозяин убрал вас из комнаты'});return view(r,u.id)};
API['POST /api/game/invite']=(req,res,b,u)=>{need(u);const r=roomOf(b&&b.id,u);const x=DB.users[String(b.uid||'')];if(!x)throw E(404,'Нет такого пользователя');
  if(r.st!=='lobby')throw E(400,'Игра уже идёт');if((x.blocked||[]).includes(u.id))throw E(403,'Пользователь не принимает приглашения');
  const o={t:'gameinv',id:r.id,kind:r.kind,name:KINDS[r.kind].n,from:u.name,fromId:u.id};sendTo(x.id,o);
  {const L=(INV.get(x.id)||[]).filter(v=>v.id!==r.id&&now()-v.ts<30*60e3);L.unshift(Object.assign({ts:now()},o));INV.set(x.id,L.slice(0,10))}
  pushTo(x.id,{type:'msg',tag:'game-'+r.id,title:'🎮 '+u.name+' зовёт играть',body:`${KINDS[r.kind].n} — нажмите, чтобы присоединиться. Код комнаты: ${r.id}`,icon:'/icon-192.png',url:'/#game='+r.id});
  return {ok:true}};
API['POST /api/game/start']=(req,res,b,u)=>{need(u);const r=roomOf(b&&b.id,u);if(r.host!==u.id)throw E(403,'Начать игру может хозяин комнаты');
  const K=KINDS[r.kind];if(r.players.length<K.min)throw E(400,`Нужно минимум ${K.min} игрока`);if(r.st==='play')throw E(400,'Игра уже идёт');
  r.st='play';r.log=[];r.counted=0;RULES[r.kind].start(r);push(r);return view(r,u.id)};
API['POST /api/game/again']=(req,res,b,u)=>{need(u);const r=roomOf(b&&b.id,u);if(r.host!==u.id)throw E(403,'Новую партию начинает хозяин комнаты');if(r.st!=='end')throw E(400,'Игра ещё идёт');
  r.st='lobby';r.g=null;log(r,'Новая партия: ждём игроков');push(r);return view(r,u.id)};
API['POST /api/game/act']=(req,res,b,u)=>{need(u);const r=roomOf(b&&b.id,u);if(r.st!=='play')throw E(400,'Игра не идёт');
  if(!ctx.limit('game:'+u.id,+(process.env.GAME_RATE||60),10e3))throw E(429,'Слишком быстро');
  RULES[r.kind].act(r,u.id,b||{});push(r);return view(r,u.id)};
API['POST /api/game/bot']=(req,res,b,u)=>{need(u);const r=roomOf(b&&b.id,u);if(r.host!==u.id)throw E(403,'Добавить бота может хозяин комнаты');
  if(!BOTAI.KINDS.has(r.kind))throw E(400,'В эту игру боты не играют — тут нужно разговаривать');if(r.st==='play')throw E(400,'Игра уже идёт');
  if(r.players.length>=KINDS[r.kind].max)throw E(400,'Комната заполнена');
  const lvl=['easy','normal','hard'].includes(b.lvl)?b.lvl:'normal';const used=new Set(r.players.map(nm));
  /* chess: a rating like on chess sites (250 … 2300); the level for draws and timers follows from it */
  const elo=r.kind==='chess'?Math.max(100,Math.min(2300,(b.elo|0)||({easy:500,normal:1100,hard:1700}[lvl]))):0;
  const name=(BOTAI.NAMES.filter(n=>!used.has('🤖 '+n)).sort(()=>Math.random()-.5)[0]||'Бот')+'';
  const lv2=elo?(elo<800?'easy':elo<1400?'normal':'hard'):lvl;
  const id='bot:'+crypto.randomBytes(4).toString('hex'),info={name:'🤖 '+name,lvl:lv2,elo:elo||undefined};BOTS.set(id,info);r.bots=r.bots||{};r.bots[id]=info;
  r.players.push(id);log(r,`${info.name} (${elo?'рейтинг '+elo:{easy:'лёгкий',normal:'средний',hard:'сильный'}[lvl]}) садится за стол`);push(r);return view(r,u.id)};
API['POST /api/game/emote']=(req,res,b,u)=>{need(u);const r=roomOf(b&&b.id,u);const e=String(b.e||'');if(!['😂','👍','😡','😱','🔥','😎','🤝','🫡'].includes(e))throw E(400,'Нет такой реакции');
  if(!ctx.limit('gem:'+u.id,8,10e3))throw E(429,'Не так быстро');for(const p of r.players)sendTo(p,{t:'gemote',id:r.id,from:u.id,name:u.name,e});return {ok:true}};
API['POST /api/game/end']=(req,res,b,u)=>{need(u);const r=roomOf(b&&b.id);if(r.host!==u.id&&!canAdm(u,'games'))throw E(403,'Нет прав');
  for(const p of r.players){WHERE.delete(p);if(isBot(p))BOTS.delete(p);else sendTo(p,{t:'game',g:null,why:'Игра завершена'})}ROOMS.delete(r.id);save();return {ok:true}};
API['GET /api/admin/games']=(req,res,b,u)=>{need(u);if(!canAdm(u,'games'))throw E(403,'Нет прав');
  return {list:[...ROOMS.values()].map(r=>({id:r.id,kind:KINDS[r.kind].n,st:r.st,players:r.players.map(nm),ts:r.ts}))}};

return {leaveAll,ROOMS,restore,BOTAI,RULES};
};
