/* Боты для «Игр с друзьями». A bot is a player of the room that lives only on the server: games.js asks
   BOT[kind](room, botId, level) what the bot does now, and plays it through the same rules as people —
   so a bot can't cheat either: it sees only its own cards, dice and fleet.
   Levels: easy — makes mistakes on purpose, normal, hard — thinks further ahead. */
'use strict';
module.exports=function bots(H){
const {AI,unoPlayable,beats,durCanAdd,durLimit,inGame}=H;
const R=()=>Math.random();
const pickR=a=>a[Math.floor(R()*a.length)];
const BOT={};
const offer=(g,uid,lvl)=>g.offer&&g.offer!==uid?{a:lvl==='easy'&&R()<.5?'draw':'nodraw'}:null;
const turnOf=(g,uid)=>g.p&&g.p[g.turn]===uid;

/* ---------------- Крестики-нолики: полный перебор ---------------- */
const TL=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function tttWin(b){for(const [a,c,d] of TL)if(b[a]!=null&&b[a]===b[c]&&b[a]===b[d])return b[a];return null}
function tttMM(b,me,cur,depth){const w=tttWin(b);if(w!=null)return w===me?10-depth:depth-10;if(b.every(x=>x!=null))return 0;
  let best=cur===me?-99:99;for(let i=0;i<9;i++)if(b[i]==null){b[i]=cur;const v=tttMM(b,me,1-cur,depth+1);b[i]=null;best=cur===me?Math.max(best,v):Math.min(best,v)}return best}
BOT.ttt=(r,uid,lvl)=>{const g=r.g;const o=offer(g,uid,lvl);if(o)return o;if(!turnOf(g,uid))return null;
  const e=[];g.b.forEach((c,i)=>c==null&&e.push(i));if(!e.length)return null;
  let i;if(lvl==='easy'&&R()<.5)i=pickR(e);
  else{let best=-99,L=[];for(const k of e){const b=g.b.slice();b[k]=g.turn;const v=tttMM(b,g.turn,1-g.turn,1);if(v>best){best=v;L=[k]}else if(v===best)L.push(k)}i=pickR(L)}
  return {a:'move',x:i%3,y:Math.floor(i/3)}};

/* ---------------- Гомоку: оценка линий вокруг клетки ---------------- */
function gmLine(b,n,x,y,v){let s=0;for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){let k=1,open=0;
    for(const sg of [1,-1]){let i=1;for(;;){const X=x+dx*i*sg,Y=y+dy*i*sg;if(X<0||Y<0||X>=n||Y>=n)break;const c=b[Y*n+X];if(c===v){k++;i++;continue}if(c==null)open++;break}}
    if(k>=5)s+=1e6;else if(k===4)s+=open===2?2e5:open===1?2e4:0;else if(k===3)s+=open===2?6000:open===1?500:0;else if(k===2)s+=open===2?300:open===1?40:0;else s+=open*5}return s}
BOT.gomoku=(r,uid,lvl)=>{const g=r.g;const o=offer(g,uid,lvl);if(o)return o;if(!turnOf(g,uid))return null;const n=g.n,b=g.b,me=g.turn;
  if(b.every(c=>c==null))return {a:'move',x:7,y:7};
  const C=[];for(let y=0;y<n;y++)for(let x=0;x<n;x++){if(b[y*n+x]!=null)continue;let near=false;for(let dy=-2;dy<=2&&!near;dy++)for(let dx=-2;dx<=2;dx++){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<n&&Y<n&&b[Y*n+X]!=null){near=true;break}}if(near)C.push([x,y])}
  const def=lvl==='easy'?.5:lvl==='hard'?1:.9;let best=-1,L=[];
  for(const [x,y] of C){const v=gmLine(b,n,x,y,me)*1.1+gmLine(b,n,x,y,1-me)*def+(lvl==='easy'?R()*400:R()*5);if(v>best){best=v;L=[[x,y]]}else if(v===best)L.push([x,y])}
  const [x,y]=pickR(L);return {a:'move',x,y}};

/* ---------------- Четыре в ряд: минимакс с отсечением ---------------- */
const C4ORD=[3,2,4,1,5,0,6];
function c4Drop(b,x){for(let y=0;y<6;y++)if(b[y*7+x]==null)return y;return -1}
function c4Win(b,x,y,v){for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){let k=1;for(const s of [1,-1]){let i=1;for(;;){const X=x+dx*i*s,Y=y+dy*i*s;if(X<0||Y<0||X>=7||Y>=6||b[Y*7+X]!==v)break;k++;i++}}if(k>=4)return true}return false}
function c4Eval(b,me){let s=0;const W=(cells)=>{let m=0,o=0;for(const [x,y] of cells){const c=b[y*7+x];if(c===me)m++;else if(c!=null)o++}if(m&&o)return 0;if(m)return [0,1,8,60,1000][m];if(o)return -[0,1,10,80,1000][o];return 0};
  for(let y=0;y<6;y++)for(let x=0;x<7;x++)for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){const L=[];for(let i=0;i<4;i++){const X=x+dx*i,Y=y+dy*i;if(X<0||Y<0||X>=7||Y>=6)break;L.push([X,Y])}if(L.length===4)s+=W(L)}
  for(let y=0;y<6;y++)if(b[y*7+3]===me)s+=4;return s}
function c4MM(b,me,cur,d,a,bt){let any=false;
  for(const x of C4ORD){const y=c4Drop(b,x);if(y<0)continue;any=true;b[y*7+x]=cur;
    let v;if(c4Win(b,x,y,cur))v=cur===me?1e6+d:-1e6-d;else if(d<=0)v=c4Eval(b,me);else v=c4MM(b,me,1-cur,d-1,a,bt);b[y*7+x]=null;
    if(cur===me){if(v>a)a=v}else{if(v<bt)bt=v}if(a>=bt)break}
  if(!any)return 0;return cur===me?a:bt}
BOT.c4=(r,uid,lvl)=>{const g=r.g;const o=offer(g,uid,lvl);if(o)return o;if(!turnOf(g,uid))return null;const b=g.b.slice(),me=g.turn;
  const cols=C4ORD.filter(x=>c4Drop(b,x)>=0);if(lvl==='easy'&&R()<.35)return {a:'move',x:pickR(cols)};
  const D=lvl==='hard'?5:lvl==='easy'?1:4;let best=-Infinity,L=[];
  for(const x of cols){const y=c4Drop(b,x);b[y*7+x]=me;const v=c4Win(b,x,y,me)?2e6:c4MM(b,me,1-me,D-1,-Infinity,Infinity);b[y*7+x]=null;if(v>best){best=v;L=[x]}else if(v===best)L.push(x)}
  return {a:'move',x:pickR(L)}};

/* ---------------- Реверси: углы ценнее всего ---------------- */
const RW=[100,-20,10,5,5,10,-20,100,-20,-50,-2,-2,-2,-2,-50,-20,10,-2,1,1,1,1,-2,10,5,-2,1,0,0,1,-2,5,5,-2,1,0,0,1,-2,5,10,-2,1,1,1,1,-2,10,-20,-50,-2,-2,-2,-2,-50,-20,100,-20,10,5,5,10,-20,100];
function rvPlay(b,x,y,v){const n=b.slice(),f=AI.rvFlips(b,x,y,v);n[y*8+x]=v;for(const [X,Y] of f)n[Y*8+X]=v;return n}
const rvScore=(b,me)=>b.reduce((s,c,i)=>s+(c===me?RW[i]:c==null?0:-RW[i]),0);
BOT.reversi=(r,uid,lvl)=>{const g=r.g;const o=offer(g,uid,lvl);if(o)return o;if(!turnOf(g,uid))return null;const me=g.turn,M=AI.rvMoves(g.b,me);if(!M.length)return null;
  if(lvl==='easy'&&R()<.4){const [x,y]=pickR(M);return {a:'move',x,y}}
  let best=-Infinity,L=[];
  for(const [x,y] of M){const n=rvPlay(g.b,x,y,me);let v;
    if(lvl==='hard'){const O=AI.rvMoves(n,1-me);v=O.length?Math.min(...O.map(([a,c])=>rvScore(rvPlay(n,a,c,1-me),me))):rvScore(n,me)+30}
    else v=rvScore(n,me)+AI.rvFlips(g.b,x,y,me).length;
    if(v>best){best=v;L=[[x,y]]}else if(v===best)L.push([x,y])}
  const [x,y]=pickR(L);return {a:'move',x,y}};

/* ---------------- Шашки: перебор на 2–3 хода ---------------- */
function ckSim(b,m){const n=b.map(row=>row.map(p=>p?{c:p.c,k:p.k}:null));let at=m.from,mv=m;
  for(let guard=0;guard<14;guard++){const P=n[at[1]][at[0]];n[at[1]][at[0]]=null;n[mv.to[1]][mv.to[0]]=P;if(mv.cap)n[mv.cap[1]][mv.cap[0]]=null;
    if(!P.k&&((P.c==='w'&&mv.to[1]===7)||(P.c==='b'&&mv.to[1]===0)))P.k=true;
    if(!mv.cap)break;const more=AI.ckCaps({b:n},mv.to[0],mv.to[1],[]);if(!more.length)break;at=mv.to;mv=more[0]}
  return n}
const ckMat=(b,c)=>{let s=0;for(let y=0;y<8;y++)for(let x=0;x<8;x++){const p=b[y][x];if(!p)continue;const v=(p.k?300:100)+(p.k?0:(p.c==='w'?y:7-y)*3);s+=p.c===c?v:-v}return s};
function ckMM(b,turn,me,d){const c=turn===0?'w':'b',L=AI.ckLegal({b,turn,chain:null});if(!L.length)return turn===me?-1e5:1e5;if(d<=0)return ckMat(b,me===0?'w':'b');
  let best=turn===me?-Infinity:Infinity;for(const m of L){const v=ckMM(ckSim(b,m),1-turn,me,d-1);best=turn===me?Math.max(best,v):Math.min(best,v)}void c;return best}
BOT.checkers=(r,uid,lvl)=>{const g=r.g;const o=offer(g,uid,lvl);if(o)return o;if(!turnOf(g,uid))return null;const L=AI.ckLegal(g);if(!L.length)return null;
  let m;if(lvl==='easy'&&R()<.4)m=pickR(L);
  else{const D=lvl==='hard'?3:2;let best=-Infinity,B=[];for(const x of L){const v=g.chain?ckMat(ckSim(g.b,x),g.turn===0?'w':'b'):ckMM(ckSim(g.b,x),1-g.turn,g.turn,D-1);if(v>best){best=v;B=[x]}else if(v===best)B.push(x)}m=pickR(B)}
  return {a:'move',from:m.from,to:m.to}};

/* ---------------- Шахматы: альфа-бета с материалом и позицией ---------------- */
const PV={P:100,N:320,B:330,R:500,Q:900,K:0};
const oppC=c=>c==='w'?'b':'w';
function chNext(st,m,c){const b=AI.chApply(st.b,m,c),p=st.b[m.from[1]][m.from[0]],cs={...st.cs};
  if(p[1]==='K'){cs[c+'K']=0;cs[c+'Q']=0}
  for(const [x,y,k] of [[0,0,'wQ'],[7,0,'wK'],[0,7,'bQ'],[7,7,'bK']])if((m.from[0]===x&&m.from[1]===y)||(m.to[0]===x&&m.to[1]===y))cs[k]=0;
  return {b,cs,ep:m.dbl?[m.from[0],(m.from[1]+m.to[1])/2]:null}}
function chEval(b,c){let s=0,mat=0;for(let y=0;y<8;y++)for(let x=0;x<8;x++){const p=b[y][x];if(p&&p[1]!=='K'&&p[1]!=='P')mat+=PV[p[1]]}
  const end=mat<2600;
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){const p=b[y][x];if(!p)continue;const t=p[1],w=p[0]==='w',ry=w?y:7-y,cen=3.5-Math.max(Math.abs(3.5-x),Math.abs(3.5-y));let v=PV[t];
    if(t==='P')v+=ry*ry*1.6+(x>=2&&x<=5?ry*3:0);
    else if(t==='N')v+=cen*10-(ry===0?10:0);
    else if(t==='B')v+=cen*5-(ry===0?8:0);
    else if(t==='R')v+=ry===6?18:0;
    else if(t==='Q')v+=cen*2;
    else if(t==='K')v+=end?cen*12:(ry===0?(x<=2||x>=6?25:0):-25-ry*10);
    s+=p[0]===c?v:-v}
  return s}
const chCap=(st,m)=>{const t=st.b[m.to[1]][m.to[0]];return t?PV[t[1]]*10-PV[st.b[m.from[1]][m.from[0]][1]]:m.ep?990:m.promo?800:-1e4};
/* a search can be stopped when its time is up (the server must stay quick for everybody) */
const ABORT={};let DL=0,NODES=0;const tick=()=>{if((++NODES&127)===0&&Date.now()>DL)throw ABORT};
function chQ(st,c,a,b,d){tick();const stand=chEval(st.b,c);if(stand>=b)return stand;if(stand>a)a=stand;if(d<=0)return stand;
  const L=AI.chLegal(st,c).filter(m=>st.b[m.to[1]][m.to[0]]||m.ep||m.promo==='Q').sort((x,y)=>chCap(st,y)-chCap(st,x));
  for(const m of L){const v=-chQ(chNext(st,m,c),oppC(c),-b,-a,d-1);if(v>=b)return v;if(v>a)a=v}return a}
function chNM(st,c,d,a,b,ply){tick();const L=AI.chLegal(st,c);
  if(!L.length){const k=AI.kingAt(st.b,c);return k&&AI.attacked(st.b,k[0],k[1],oppC(c))?-1e6+ply:0}
  if(d<=0)return chQ(st,c,a,b,3);
  L.sort((x,y)=>chCap(st,y)-chCap(st,x));
  for(const m of L){const v=-chNM(chNext(st,m,c),oppC(c),d-1,-b,-a,ply+1);if(v>=b)return v;if(v>a)a=v}return a}
/* Chess bots by rating, like on chess sites. A rating sets how deep the bot thinks, how much it "misjudges" moves
   (noise in centipawns) and how often it simply blunders. ~250 makes random moves and hangs pieces; 2000 thinks
   4 half-moves ahead with captures to the end, without mistakes. */
const ELO=[[250,1,380,.5,0],[500,1,200,.3,0],[800,2,100,.15,250],[1100,2,50,.07,350],[1400,3,24,.03,700],[1700,3,9,.008,1000],[2000,4,0,0,1500],[2300,5,0,0,2200]];
function eloCfg(elo){let c=ELO[0];for(const x of ELO)if(elo>=x[0])c=x;return {d:c[1],noise:c[2],blunder:c[3],ms:c[4]||200}}
function chScores(st,c,L,maxD,ms){DL=Date.now()+ms;NODES=0;let done=L.map(m=>({m,v:chCap(st,m)/100}));
  for(let d=1;d<=maxD;d++){try{const cur=[];let best=-Infinity;
      for(const x of done.slice().sort((a,b)=>b.v-a.v)){const v=-chNM(chNext(st,x.m,c),oppC(c),d-1,-Infinity,Infinity,1);cur.push({m:x.m,v});if(v>best)best=v}
      done=cur}catch(e){if(e!==ABORT)throw e;break}
    if(Date.now()>DL)break}
  return done}
BOT.chess=(r,uid,lvl,info)=>{const g=r.g;const elo=(info&&info.elo)||({easy:500,normal:1100,hard:1700}[lvl]||1100),C2=eloCfg(elo);
  const o=offer(g,uid,elo<800?'easy':lvl);if(o)return o;if(!turnOf(g,uid))return null;const c=g.turn===0?'w':'b',st={b:g.b,cs:g.cs,ep:g.ep};
  const L=AI.chLegal(st,c);if(!L.length)return null;let m;
  if(R()<C2.blunder)m=pickR(L);  /* a careless move, like a beginner */
  else{const sc=chScores(st,c,L,C2.d,C2.ms);let best=-Infinity;
    for(const x of sc){const v=x.v+(C2.noise?(R()+R()-1)*C2.noise:0);if(v>best){best=v;m=x.m}}}
  /* weak bots promote to a queen only most of the time */
  const promo=m.promo?(elo<500&&R()<.3?pickR(['R','B','N']):'Q'):'Q';
  return {a:'move',from:m.from,to:m.to,promo}};

/* ---------------- Морской бой: добиваем раненые, остальное — «шахматкой» ---------------- */
const K=(x,y)=>x+','+y;
BOT.sea=(r,uid,lvl)=>{const g=r.g;
  if(g.phase==='place')return g.ready[uid]?null:{a:'ready'};
  if(!turnOf(g,uid))return null;const S=g.shots[uid],free=(x,y)=>x>=0&&y>=0&&x<10&&y<10&&!S[K(x,y)];
  if(lvl!=='easy'||R()<.5){const hits=Object.entries(S).filter(([,v])=>v==='h').map(([k])=>k.split(',').map(Number));
    if(hits.length){const C=[];
      if(hits.length>1){const hor=hits.every(h=>h[1]===hits[0][1]);const xs=hits.map(h=>h[0]),ys=hits.map(h=>h[1]);
        if(hor){C.push([Math.min(...xs)-1,ys[0]],[Math.max(...xs)+1,ys[0]])}else{C.push([xs[0],Math.min(...ys)-1],[xs[0],Math.max(...ys)+1])}}
      else{const [x,y]=hits[0];C.push([x+1,y],[x-1,y],[x,y+1],[x,y-1])}
      const ok=C.filter(([x,y])=>free(x,y));if(ok.length){const [x,y]=pickR(ok);return {a:'shoot',x,y}}}}
  const E=[],P=[];for(let x=0;x<10;x++)for(let y=0;y<10;y++)if(free(x,y)){E.push([x,y]);if((x+y)%2===0)P.push([x,y])}
  const [x,y]=pickR(lvl!=='easy'&&P.length?P:E);return {a:'shoot',x,y}};

/* ---------------- Уно ---------------- */
BOT.uno=(r,uid,lvl)=>{const g=r.g;if(!g||g.roundWin)return null;const hand=g.hands[uid]||[];
  const best=()=>{const n={r:0,y:0,g:0,b:0};for(const c of hand)if(n[c.c]!=null)n[c.c]++;return Object.entries(n).sort((a,b)=>b[1]-a[1])[0][0]};
  if(g.needColor===uid)return {a:'color',color:best()};
  if(g.catch&&g.catch!==uid&&lvl!=='easy'&&R()<(lvl==='hard'?.85:.4))return {a:'catch',t:g.catch};
  if(g.order[g.cur]!==uid||g.needColor)return null;
  if(g.pend&&g.pend.to===uid)return {a:lvl==='hard'&&R()<.35?'challenge':'accept'};
  const P=hand.filter(c=>unoPlayable(g,c)&&(!g.drew||g.drew===c.id));
  if(hand.length===2&&!g.uno[uid]&&P.length&&(lvl!=='easy'||R()<.6))return {a:'uno'};
  if(!P.length)return {a:g.drew?'pass':'draw'};
  const nx=g.order[((g.cur+g.dir)%g.order.length+g.order.length)%g.order.length],danger=g.hands[nx]&&g.hands[nx].length<=3;
  const val=c=>{let v=0;if(c.c===g.color)v+=5;if(/^\d$/.test(c.v))v+=+c.v/3;if(['s','r','d2'].includes(c.v))v+=danger?9:2;if(c.v==='w')v-=4;if(c.v==='w4')v-=danger?-6:8;return v+(lvl==='easy'?R()*8:R())};
  const c=P.sort((a,b)=>val(b)-val(a))[0];return c.c==='w'?{a:'play',card:c.id,color:best()}:{a:'play',card:c.id}};

/* ---------------- Дурак ---------------- */
BOT.durak=(r,uid,lvl)=>{const g=r.g;if(!g||g.out.includes(uid)||!g.order.includes(uid))return null;const hand=g.hands[uid];if(!hand.length)return null;
  const cost=c=>(c.s===g.trump?100:0)+c.r;const low=L=>L.slice().sort((a,b)=>cost(a)-cost(b))[0];
  if(uid===g.def){if(g.took)return null;const i=g.table.findIndex(x=>!x.d);if(i<0)return null;
    const can=hand.filter(c=>beats(g,g.table[i].a,c));
    /* a weak bot takes rather than spend a high trump early */
    if(!can.length)return {a:'take'};const c=low(can);if(lvl!=='easy'&&c.s===g.trump&&c.r>=12&&g.deck>6&&g.table.length<=1)return {a:'take'};
    return {a:'defend',card:c.id,on:i}}
  if(!g.table.length){if(g.att!==uid)return null;
    const byR={};for(const c of hand)if(c.s!==g.trump)(byR[c.r]=byR[c.r]||[]).push(c);const pair=Object.values(byR).find(a=>a.length>1);
    return {a:'attack',card:(lvl!=='easy'&&pair?low(pair):low(hand)).id}}
  const ranks=new Set(g.table.flatMap(x=>[x.a.r].concat(x.d?[x.d.r]:[]))),open=g.table.filter(x=>!x.d).length;
  const room=g.table.length<durLimit(g)&&(g.took?g.table.length<g.defStart:open<g.hands[g.def].length);
  if(room){const add=hand.filter(c=>ranks.has(c.r)&&(c.s!==g.trump||!g.deck)&&(c.r<=11||!g.deck||g.took));if(add.length&&(lvl!=='easy'||R()<.6))return {a:'attack',card:low(add).id}}
  if((g.took||!open)&&!g.passed.includes(uid))return {a:'pass'};
  return null};

/* ---------------- Покер ---------------- */
BOT.poker=(r,uid,lvl)=>{const g=r.g;if(!g||g.cur!==uid||g.street===4)return null;const hole=g.hole[uid];if(!hole)return null;
  let st;if(!g.board.length){const [a,b]=hole,hi=Math.max(a.r,b.r),lo=Math.min(a.r,b.r);st=a.r===b.r?.55+a.r/40:(hi+lo)/40+(a.s===b.s?.05:0)+(hi-lo<=2?.03:0);if(hi===14)st+=.08}
  else{const v=AI.best7(hole.concat(g.board));st=[.18,.45,.66,.76,.82,.86,.92,.97,1][v[0]]+(v[0]===1&&v[1]>=11?.08:0)}
  if(lvl==='easy')st+=(R()-.5)*.35;else if(lvl==='normal')st+=(R()-.5)*.12;
  let pot=0;for(const p of g.inHand)pot+=g.total[p];const call=g.toCall-g.bet[uid],stack=g.chips[uid],max=g.bet[uid]+stack;
  const raise=k=>{const to=Math.min(max,g.toCall+g.minRaise*k);return to<=g.toCall?(call>0?{a:'call'}:{a:'check'}):to>=max?{a:'allin'}:{a:'raise',to}};
  if(st>.85&&R()<.75)return raise(st>.95?4:2);
  if(st>.7&&R()<.45)return raise(1);
  if(call<=0)return R()<(lvl==='hard'?.08:.04)?raise(1):{a:'check'};
  const odds=call/(pot+call);
  if(st>=odds+.12||(call<=g.bb&&st>.3))return {a:'call'};
  if(lvl!=='easy'&&R()<.04)return raise(2);
  return {a:'fold'}};

/* ---------------- Блэкджек: базовая стратегия ---------------- */
BOT.bj=(r,uid,lvl)=>{const g=r.g;if(!g)return null;
  if(g.phase==='bet'){if(g.bets[uid]||g.chips[uid]<10)return null;return {a:'bet',amt:Math.max(10,Math.min(g.chips[uid],Math.round(g.chips[uid]*.06/10)*10))}}
  if(g.phase!=='play'||g.cur!==uid)return null;const h=g.hands[uid].find(h=>!h.done);if(!h)return null;
  const {v,soft}=AI.bjVal(h.cards),up=g.dealer[0]?(g.dealer[0].r>=11&&g.dealer[0].r<=13?10:g.dealer[0].r===14?11:g.dealer[0].r):10;
  if(lvl==='easy')return {a:v<15||(v<17&&R()<.5)?'hit':'stand'};
  if(h.cards.length===2&&g.chips[uid]>=h.bet&&(v===11||(v===10&&up<10)||(v===9&&up>=3&&up<=6)))return {a:'double'};
  if(soft)return {a:v<=17||(v===18&&up>=9)?'hit':'stand'};
  if(v<=11)return {a:'hit'};if(v===12)return {a:up>=4&&up<=6?'stand':'hit'};if(v<=16)return {a:up>=7?'hit':'stand'};return {a:'stand'}};

/* ---------------- Покер на костях ---------------- */
BOT.yacht=(r,uid,lvl)=>{const g=r.g;if(!g||g.order[g.turn]!==uid)return null;const S=g.sheet[uid],d=g.dice;
  if(!g.rolls)return {a:'roll'};
  const cnt=[0,0,0,0,0,0,0];d.forEach(x=>cnt[x]++);const yah=new Set(d).size===1,joker=yah&&S.y!=null&&S[String(d[0])]!=null;
  const open=AI.YC.filter(k=>S[k]==null),sc=k=>AI.yScore(d,k,joker);
  const great=open.some(k=>(k==='y'&&sc(k)===50)||(k==='ls'&&sc(k)===40)||(k==='fh'&&sc(k)===25&&lvl!=='easy'));
  if(g.rolls<3&&!great){
    /* what to keep: a run for a straight or the most frequent face */
    const u=[...new Set(d)].sort((a,b)=>a-b);let run=[];for(const s of [[1,2,3,4],[2,3,4,5],[3,4,5,6]]){const hv=s.filter(x=>u.includes(x));if(hv.length>run.length)run=hv}
    let keep;const f=[1,2,3,4,5,6].sort((a,b)=>cnt[b]-cnt[a]||b-a)[0];
    if(run.length>=3&&cnt[f]<3&&(S.ls==null||S.ss==null))keep=run;else keep=null;
    const want=[0,0,0,0,0];if(keep){const used=new Set();d.forEach((x,i)=>{if(keep.includes(x)&&!used.has(x)){used.add(x);want[i]=1}})}else d.forEach((x,i)=>{if(x===f)want[i]=1});
    if(lvl==='easy'&&R()<.3)want.fill(0);
    for(let i=0;i<5;i++)if(!!g.held[i]!==!!want[i])return {a:'hold',i};
    return {a:'roll'}}
  /* pick the line: the most points, the upper part counts more while the bonus is possible, spare 0 in the least useful line */
  const w=k=>{const s=sc(k);if(/^[1-6]$/.test(k))return s+(s>=3*+k?10:-4);if(k==='ch')return s-14;if(k==='y')return s?s+20:0;return s};
  let best=null,bv=-1;for(const k of open){const v=w(k);if(v>bv){bv=v;best=k}}
  if(bv<=0){const order=['1','y','2','ls','ss','3','4k','fh','3k','4','5','6','ch'];best=order.find(k=>open.includes(k))||open[0]}
  return {a:'score',c:best}};

/* ---------------- Лжец ---------------- */
BOT.liar=(r,uid,lvl)=>{const g=r.g;if(!g)return null;if(g.reveal)return null;if(g.cur!==uid)return null;
  const mine=g.dice[uid]||[],total=g.order.reduce((s,p)=>s+g.n[p],0),other=total-mine.length;
  const exp=f=>mine.filter(x=>x===f||(f!==1&&x===1)).length+other*(f===1?1/6:1/3);
  const b=g.bid;if(b&&b.by!==uid){const e=exp(b.f);if(b.q>e+(lvl==='easy'?1.8:lvl==='hard'?.6:1)||b.q>total)return {a:'call'}}
  /* the cheapest legal bid on the face we hold most of */
  let best=null,bs=-1e9;for(let f=1;f<=6;f++){const e=exp(f);for(let q=1;q<=total;q++){if(!AI.lrOk(g,q,f))continue;const v=e-q+(lvl==='easy'?R()*1.5:R()*.3);if(v>bs){bs=v;best={q,f}}break}}
  if(!best||(b&&bs<-1.5&&lvl!=='easy'))return b?{a:'call'}:{a:'bid',q:1,f:2};
  return {a:'bid',q:best.q,f:best.f}};

const NAMES=['Робо-Вася','Кибер-Маша','Бот Лёха','Железный Гена','Нейро-Катя','Бот Тимофей','Кубик','Байт','Пиксель','Чипа','Гаечка','Транзистор'];
return {BOT,NAMES,KINDS:new Set(Object.keys(BOT))};
};
