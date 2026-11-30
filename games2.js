/* Ещё игры для «Игр с друзьями»: настольные (крестики-нолики, гомоку, четыре в ряд, реверси, шашки, шахматы, морской бой),
   карточные (покер, блэкджек), кости (покер на костях, лжец) и компанейские (мафия, шпион).
   Every rule is checked here, on the server. The state of a room is plain JSON, so it is saved and survives a restart. */
'use strict';
module.exports=function(H){
const {E,rnd,shuffle,pick,nm,log}=H;
const KINDS={},RULES={},VIEW={},LEAVE={};
const other=(g,uid)=>g.p.find(p=>p!==uid);
const K=(x,y)=>x+','+y;

/* ---------- common for two-player board games: resign, draw offer, turn ---------- */
function duel(r,uid,a,g){
  if(a==='resign'){g.win=other(g,uid);g.why=nm(uid)+' сдаётся';r.st='end';log(r,`🏳 ${nm(uid)} сдаётся. Побеждает ${nm(g.win)}`);return true}
  if(a==='draw'){if(g.offer&&g.offer!==uid){g.win='draw';g.why='Ничья по соглашению';r.st='end';log(r,'🤝 Ничья по соглашению');return true}
    g.offer=uid;log(r,`🤝 ${nm(uid)} предлагает ничью`);return true}
  if(a==='nodraw'){if(g.offer&&g.offer!==uid){g.offer=null;log(r,`${nm(uid)} отказывается от ничьей`)}return true}
  return false;
}
const myTurn=(g,uid)=>{if(g.p[g.turn]!==uid)throw E(400,'Сейчас ход соперника')};
const two=(n,o)=>({n,min:2,max:2,...o});

/* =========== Крестики-нолики (3×3, три в ряд) и Гомоку (15×15, пять в ряд) =========== */
function lineWin(b,n,k,x,y,v){for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){const L=[[x,y]];
  for(const s of [1,-1]){let i=1;while(true){const X=x+dx*i*s,Y=y+dy*i*s;if(X<0||Y<0||X>=n||Y>=n||b[Y*n+X]!==v)break;L.push([X,Y]);i++}}
  if(L.length>=k)return L}return null}
function makeLine(kind,name,n,k){
  KINDS[kind]=two(name);
  RULES[kind]={start(r){r.g={n,k,b:Array(n*n).fill(null),p:shuffle(r.players.slice()),turn:0,win:null,line:null,last:null,moves:0};log(r,`Первым ходит ${nm(r.g.p[0])} (${n===3?'✕':'чёрные'})`)},
    act(r,uid,b){const g=r.g,a=String(b.a||'');if(duel(r,uid,a,g))return;if(a!=='move')throw E(400,'Неизвестный ход');myTurn(g,uid);
      const x=b.x|0,y=b.y|0;if(x<0||y<0||x>=n||y>=n||g.b[y*n+x])throw E(400,'Клетка занята');
      const v=g.turn;g.b[y*n+x]=v;g.last=[x,y];g.moves++;g.offer=null;
      const L=lineWin(g.b,n,k,x,y,v);if(L){g.win=uid;g.line=L;r.st='end';log(r,`🏆 ${nm(uid)} собирает ${k} в ряд!`);return}
      if(g.moves>=n*n){g.win='draw';r.st='end';log(r,'Ничья — поле заполнено');return}
      g.turn^=1}};
  VIEW[kind]=(r,uid)=>({...r.g,me:r.g.p.indexOf(uid)});
}
makeLine('ttt','Крестики-нолики',3,3);
makeLine('gomoku','Гомоку',15,5);

/* =========== Четыре в ряд (7×6, фишки падают вниз) =========== */
KINDS.c4=two('Четыре в ряд');
RULES.c4={start(r){r.g={w:7,h:6,b:Array(42).fill(null),p:shuffle(r.players.slice()),turn:0,win:null,line:null,last:null,moves:0};log(r,`Первым ходит ${nm(r.g.p[0])} (красные)`)},
  act(r,uid,b){const g=r.g,a=String(b.a||'');if(duel(r,uid,a,g))return;if(a!=='move')throw E(400,'Неизвестный ход');myTurn(g,uid);
    const x=b.x|0;if(x<0||x>=7)throw E(400,'Нет такого столбца');let y=-1;for(let i=0;i<6;i++)if(g.b[i*7+x]==null){y=i;break}if(y<0)throw E(400,'Столбец заполнен');
    g.b[y*7+x]=g.turn;g.last=[x,y];g.moves++;g.offer=null;
    for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){const L=[[x,y]];for(const s of [1,-1]){let i=1;while(true){const X=x+dx*i*s,Y=y+dy*i*s;if(X<0||Y<0||X>=7||Y>=6||g.b[Y*7+X]!==g.turn)break;L.push([X,Y]);i++}}
      if(L.length>=4){g.win=uid;g.line=L;r.st='end';log(r,`🏆 ${nm(uid)} собирает четыре в ряд!`);return}}
    if(g.moves>=42){g.win='draw';r.st='end';log(r,'Ничья');return}g.turn^=1}};
VIEW.c4=(r,uid)=>({...r.g,me:r.g.p.indexOf(uid)});

/* =========== Реверси (Отелло) =========== */
KINDS.reversi=two('Реверси');
const DIR8=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
function rvFlips(b,x,y,v){if(b[y*8+x]!=null)return [];const out=[];for(const [dx,dy] of DIR8){const L=[];let X=x+dx,Y=y+dy;
  while(X>=0&&Y>=0&&X<8&&Y<8&&b[Y*8+X]===1-v){L.push([X,Y]);X+=dx;Y+=dy}if(L.length&&X>=0&&Y>=0&&X<8&&Y<8&&b[Y*8+X]===v)out.push(...L)}return out}
const rvMoves=(b,v)=>{const m=[];for(let y=0;y<8;y++)for(let x=0;x<8;x++)if(rvFlips(b,x,y,v).length)m.push([x,y]);return m};
RULES.reversi={start(r){const b=Array(64).fill(null);b[27]=b[36]=1;b[28]=b[35]=0;r.g={b,p:shuffle(r.players.slice()),turn:0,win:null,last:null,flip:[]};log(r,`Первыми ходят чёрные — ${nm(r.g.p[0])}`)},
  act(r,uid,b){const g=r.g,a=String(b.a||'');if(duel(r,uid,a,g))return;if(a!=='move')throw E(400,'Неизвестный ход');myTurn(g,uid);
    const x=b.x|0,y=b.y|0,v=g.turn;const f=x>=0&&y>=0&&x<8&&y<8?rvFlips(g.b,x,y,v):[];if(!f.length)throw E(400,'Сюда ходить нельзя: нужно перевернуть хотя бы одну фишку');
    g.b[y*8+x]=v;for(const [X,Y] of f)g.b[Y*8+X]=v;g.last=[x,y];g.flip=f;g.offer=null;
    if(rvMoves(g.b,1-v).length){g.turn=1-v;return}
    if(rvMoves(g.b,v).length){log(r,`${nm(g.p[1-v])} пропускает ход — нет ходов`);return}
    const c0=g.b.filter(x=>x===0).length,c1=g.b.filter(x=>x===1).length;r.st='end';g.score=[c0,c1];
    g.win=c0===c1?'draw':g.p[c0>c1?0:1];log(r,g.win==='draw'?`Ничья ${c0}:${c1}`:`🏆 ${nm(g.win)} побеждает ${Math.max(c0,c1)}:${Math.min(c0,c1)}`)}};
VIEW.reversi=(r,uid)=>{const g=r.g,me=g.p.indexOf(uid);return {...g,me,moves:r.st==='play'&&g.turn===me?rvMoves(g.b,me):[],count:[g.b.filter(x=>x===0).length,g.b.filter(x=>x===1).length]}};

/* =========== Шашки русские: бить обязательно (и назад), дамка ходит и бьёт на любое расстояние,
   «турецкий удар» — сбитые снимаются после хода, дамка, ставшая ею во время взятия, бьёт дальше как дамка =========== */
KINDS.checkers=two('Шашки');
const inB=(x,y)=>x>=0&&y>=0&&x<8&&y<8;
function ckCaps(g,x,y,taken){const P=g.b[y][x],res=[];const tk=new Set(taken.map(([a,b])=>K(a,b)));
  for(const [dx,dy] of [[1,1],[1,-1],[-1,1],[-1,-1]]){
    if(!P.k){const ex=x+dx,ey=y+dy,lx=x+2*dx,ly=y+2*dy;if(inB(lx,ly)&&g.b[ey][ex]&&g.b[ey][ex].c!==P.c&&!tk.has(K(ex,ey))&&!g.b[ly][lx])res.push({to:[lx,ly],cap:[ex,ey]});continue}
    let X=x+dx,Y=y+dy;while(inB(X,Y)&&!g.b[Y][X]){X+=dx;Y+=dy}
    if(!inB(X,Y)||g.b[Y][X].c===P.c||tk.has(K(X,Y)))continue;const cap=[X,Y];X+=dx;Y+=dy;const lands=[];
    while(inB(X,Y)&&!g.b[Y][X]){lands.push([X,Y]);X+=dx;Y+=dy}
    /* a king must land where it can go on capturing, if there is such a square */
    const more=lands.filter(([lx,ly])=>{const s=g.b[y][x];g.b[y][x]=null;g.b[ly][lx]=s;const ok=ckCaps(g,lx,ly,taken.concat([cap])).length>0;g.b[ly][lx]=null;g.b[y][x]=s;return ok});
    for(const l of (more.length?more:lands))res.push({to:l,cap})}
  return res}
function ckSteps(g,x,y){const P=g.b[y][x],res=[];for(const [dx,dy] of [[1,1],[1,-1],[-1,1],[-1,-1]]){
  if(!P.k){if(dy!==(P.c==='w'?1:-1))continue;if(inB(x+dx,y+dy)&&!g.b[y+dy][x+dx])res.push({to:[x+dx,y+dy]});continue}
  let X=x+dx,Y=y+dy;while(inB(X,Y)&&!g.b[Y][X]){res.push({to:[X,Y]});X+=dx;Y+=dy}}return res}
function ckLegal(g){const c=g.turn===0?'w':'b',out=[];
  if(g.chain){const [x,y]=g.chain.at;for(const m of ckCaps(g,x,y,g.chain.taken))out.push({from:[x,y],...m});return out}
  for(let y=0;y<8;y++)for(let x=0;x<8;x++)if(g.b[y][x]&&g.b[y][x].c===c)for(const m of ckCaps(g,x,y,[]))out.push({from:[x,y],...m});
  if(out.length)return out;
  for(let y=0;y<8;y++)for(let x=0;x<8;x++)if(g.b[y][x]&&g.b[y][x].c===c)for(const m of ckSteps(g,x,y))out.push({from:[x,y],...m});return out}
const sq=([x,y])=>'abcdefgh'[x]+(y+1);
RULES.checkers={start(r){const b=[...Array(8)].map(()=>Array(8).fill(null));for(let y=0;y<8;y++)for(let x=0;x<8;x++)if((x+y)%2===0){if(y<3)b[y][x]={c:'w',k:false};if(y>4)b[y][x]={c:'b',k:false}}
    r.g={b,p:shuffle(r.players.slice()),turn:0,win:null,chain:null,last:null,quiet:0};clockStart(r.g);log(r,`Белыми играет ${nm(r.g.p[0])} — первый ход за белыми`)},
  act(r,uid,b){const g=r.g,a=String(b.a||'');if(duel(r,uid,a,g))return;if(a!=='move')throw E(400,'Неизвестный ход');myTurn(g,uid);
    const f=b.from||[],t=b.to||[];const m=ckLegal(g).find(m=>m.from[0]===f[0]&&m.from[1]===f[1]&&m.to[0]===t[0]&&m.to[1]===t[1]);
    if(!m){throw E(400,ckLegal(g).some(x=>x.cap)?'Бить обязательно!':'Так ходить нельзя')}
    clockMove(r,uid);if(g.clock&&g.clock[uid]<=0){lose(r,uid,`У ${nm(uid)} закончилось время`);return}
    const P=g.b[m.from[1]][m.from[0]];g.b[m.from[1]][m.from[0]]=null;g.b[m.to[1]][m.to[0]]=P;g.offer=null;
    const crown=!P.k&&((P.c==='w'&&m.to[1]===7)||(P.c==='b'&&m.to[1]===0));if(crown){P.k=true;log(r,`👑 ${nm(uid)}: шашка становится дамкой`)}
    g.last={from:m.from,to:m.to};
    if(m.cap){const taken=(g.chain?g.chain.taken:[]).concat([m.cap]);g.chain={at:m.to,taken};
      if(ckCaps(g,m.to[0],m.to[1],taken).length)return; /* the same piece must go on capturing */
      for(const [x,y] of taken)g.b[y][x]=null;log(r,`${nm(uid)} бьёт ${taken.length>1?taken.length+' шашки':'шашку'}`);g.chain=null;g.quiet=0}
    else{g.quiet=P.k?g.quiet+1:0}
    g.turn^=1;const opp=g.turn===0?'w':'b',left=g.b.flat().filter(p=>p&&p.c===opp).length;
    if(!left||!ckLegal(g).length){g.win=uid;r.st='end';log(r,`🏆 ${nm(uid)} побеждает${left?' — у соперника нет ходов':''}!`);return}
    if(g.quiet>=30){g.win='draw';r.st='end';log(r,'Ничья: 15 ходов только дамками без взятий')}}};
VIEW.checkers=(r,uid)=>{const g=r.g,me=g.p.indexOf(uid);return {...g,me,moves:r.st==='play'&&g.turn===me?ckLegal(g):[]}};

/* =========== Шахматы: все правила — шах, мат, пат, рокировка, взятие на проходе, превращение пешки,
   ничья: недостаточно материала, правило 50 ходов, троекратное повторение =========== */
KINDS.chess=two('Шахматы');
const PV={P:1,N:3,B:3,R:5,Q:9,K:0};
const cl=b=>b.map(r=>r.slice());
function attacked(b,x,y,by){
  const d=by==='w'?-1:1;for(const dx of [-1,1]){const X=x+dx,Y=y+d;if(inB(X,Y)&&b[Y][X]===by+'P')return true}
  for(const [dx,dy] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]){const X=x+dx,Y=y+dy;if(inB(X,Y)&&b[Y][X]===by+'N')return true}
  for(const [dx,dy] of DIR8){let X=x+dx,Y=y+dy,n=1;while(inB(X,Y)){const p=b[Y][X];if(p){if(p[0]===by){const t=p[1],diag=dx&&dy;if(t==='Q'||(t==='K'&&n===1)||(diag&&t==='B')||(!diag&&t==='R'))return true}break}X+=dx;Y+=dy;n++}}
  return false}
const kingAt=(b,c)=>{for(let y=0;y<8;y++)for(let x=0;x<8;x++)if(b[y][x]===c+'K')return [x,y]};
function chPseudo(g,c){const b=g.b,out=[],fw=c==='w'?1:-1,opp=c==='w'?'b':'w';
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){const p=b[y][x];if(!p||p[0]!==c)continue;const t=p[1],add=(X,Y,o)=>out.push({from:[x,y],to:[X,Y],...o});
    if(t==='P'){const Y=y+fw,last=c==='w'?7:0;const pr=(X,Yy,o)=>{if(Yy===last)for(const q of 'QRBN')add(X,Yy,{...o,promo:q});else add(X,Yy,o)};
      if(inB(x,Y)&&!b[Y][x]){pr(x,Y);if((c==='w'?y===1:y===6)&&!b[Y+fw][x])add(x,Y+fw,{dbl:1})}
      for(const dx of [-1,1]){const X=x+dx;if(!inB(X,Y))continue;if(b[Y][X]&&b[Y][X][0]===opp)pr(X,Y);else if(g.ep&&g.ep[0]===X&&g.ep[1]===Y)add(X,Y,{ep:1})}}
    else if(t==='N'||t==='K'){const D=t==='N'?[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]:DIR8;for(const [dx,dy] of D){const X=x+dx,Y=y+dy;if(inB(X,Y)&&(!b[Y][X]||b[Y][X][0]===opp))add(X,Y)}
      if(t==='K'){const row=c==='w'?0:7;if(y===row&&x===4&&!attacked(b,4,row,opp)){
        if(g.cs[c+'K']&&!b[row][5]&&!b[row][6]&&b[row][7]===c+'R'&&!attacked(b,5,row,opp)&&!attacked(b,6,row,opp))add(6,row,{castle:'K'});
        if(g.cs[c+'Q']&&!b[row][3]&&!b[row][2]&&!b[row][1]&&b[row][0]===c+'R'&&!attacked(b,3,row,opp)&&!attacked(b,2,row,opp))add(2,row,{castle:'Q'})}}}
    else{const D=t==='B'?DIR8.filter(([a,b2])=>a&&b2):t==='R'?DIR8.filter(([a,b2])=>!a||!b2):DIR8;
      for(const [dx,dy] of D){let X=x+dx,Y=y+dy;while(inB(X,Y)){if(b[Y][X]){if(b[Y][X][0]===opp)add(X,Y);break}add(X,Y);X+=dx;Y+=dy}}}}
  return out}
function chApply(b,m,c){const n=cl(b),p=n[m.from[1]][m.from[0]];n[m.from[1]][m.from[0]]=null;n[m.to[1]][m.to[0]]=m.promo?c+m.promo:p;
  if(m.ep)n[m.from[1]][m.to[0]]=null;if(m.castle){const row=m.to[1];if(m.castle==='K'){n[row][5]=n[row][7];n[row][7]=null}else{n[row][3]=n[row][0];n[row][0]=null}}return n}
function chLegal(g,c){const opp=c==='w'?'b':'w';return chPseudo(g,c).filter(m=>{const n=chApply(g.b,m,c),k=kingAt(n,c);return !attacked(n,k[0],k[1],opp)})}
const chKey=g=>g.b.map(r=>r.map(p=>p||'.').join('')).join('/')+g.turn+JSON.stringify(g.cs)+(g.ep||'');
function chInsufficient(b){const ps=b.flat().filter(Boolean).filter(p=>p[1]!=='K');return !ps.length||(ps.length===1&&'BN'.includes(ps[0][1]))}
RULES.chess={start(r){const back='RNBQKBNR',b=[...Array(8)].map(()=>Array(8).fill(null));for(let x=0;x<8;x++){b[0][x]='w'+back[x];b[1][x]='wP';b[6][x]='bP';b[7][x]='b'+back[x]}
    const g=r.g={b,p:shuffle(r.players.slice()),turn:0,cs:{wK:1,wQ:1,bK:1,bQ:1},ep:null,half:0,rep:{},win:null,last:null,check:false,hist:[],cap:{w:[],b:[]}};g.rep[chKey(g)]=1;clockStart(g);log(r,`Белыми играет ${nm(g.p[0])}`)},
  act(r,uid,b){const g=r.g,a=String(b.a||'');if(duel(r,uid,a,g))return;if(a!=='move')throw E(400,'Неизвестный ход');myTurn(g,uid);
    const c=g.turn===0?'w':'b',opp=c==='w'?'b':'w',f=b.from||[],t=b.to||[],promo=String(b.promo||'Q').toUpperCase();
    const m=chLegal(g,c).find(m=>m.from[0]===f[0]&&m.from[1]===f[1]&&m.to[0]===t[0]&&m.to[1]===t[1]&&(!m.promo||m.promo===promo));if(!m)throw E(400,'Так ходить нельзя');
    clockMove(r,uid);if(g.clock&&g.clock[uid]<=0){lose(r,uid,`У ${nm(uid)} закончилось время`);return}
    const p=g.b[f[1]][f[0]],tgt=m.ep?opp+'P':g.b[t[1]][t[0]];if(tgt)g.cap[c].push(tgt);
    g.b=chApply(g.b,m,c);g.offer=null;
    if(p[1]==='K'){g.cs[c+'K']=0;g.cs[c+'Q']=0}
    for(const [x,y,k] of [[0,0,'wQ'],[7,0,'wK'],[0,7,'bQ'],[7,7,'bK']])if((f[0]===x&&f[1]===y)||(t[0]===x&&t[1]===y))g.cs[k]=0;
    g.ep=m.dbl?[f[0],(f[1]+t[1])/2]:null;g.half=p[1]==='P'||tgt?0:g.half+1;g.last={from:f,to:t};
    const note=(m.castle?(m.castle==='K'?'O-O':'O-O-O'):`${p[1]==='P'?'':{N:'К',B:'С',R:'Л',Q:'Ф',K:'Кр'}[p[1]]}${sq(f)}${tgt?'×':'–'}${sq(t)}${m.promo?'='+{Q:'Ф',R:'Л',B:'С',N:'К'}[m.promo]:''}`);
    g.turn^=1;const k=kingAt(g.b,opp);g.check=attacked(g.b,k[0],k[1],c);const L=chLegal(g,opp);
    g.hist.push(note+(g.check?(L.length?'+':'#'):''));if(g.hist.length>300)g.hist.shift();
    const key=chKey(g);g.rep[key]=(g.rep[key]||0)+1;
    if(!L.length){r.st='end';if(g.check){g.win=uid;log(r,`♚ Мат! ${nm(uid)} побеждает`)}else{g.win='draw';log(r,'Пат — ничья')}return}
    if(chInsufficient(g.b)){r.st='end';g.win='draw';log(r,'Ничья: недостаточно фигур для мата');return}
    if(g.half>=100){r.st='end';g.win='draw';log(r,'Ничья по правилу 50 ходов');return}
    if(g.rep[key]>=3){r.st='end';g.win='draw';log(r,'Ничья: троекратное повторение позиции');return}
    if(g.check)log(r,`${note} — шах!`)}};
VIEW.chess=(r,uid)=>{const g=r.g,me=g.p.indexOf(uid);const {rep,...rest}=g;return {...rest,me,moves:r.st==='play'&&g.turn===me?chLegal(g,me===0?'w':'b'):[]}};

/* =========== Морской бой: 10×10, 1×4, 2×3, 3×2, 4×1, корабли не касаются даже углами; попал — стреляешь ещё =========== */
KINDS.sea=two('Морской бой');
const FLEET=[4,3,3,2,2,2,1,1,1,1];
function seaPlace(){for(let tries=0;tries<200;tries++){const occ=new Set(),ships=[];let ok=true;
  for(const len of FLEET){let placed=false;for(let k=0;k<300&&!placed;k++){const h=rnd(2)===0,x=rnd(h?11-len:10),y=rnd(h?10:11-len),cells=[];
      for(let i=0;i<len;i++)cells.push(h?[x+i,y]:[x,y+i]);
      if(cells.every(([a,b])=>{for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)if(occ.has(K(a+dx,b+dy)))return false;return true})){cells.forEach(([a,b])=>occ.add(K(a,b)));ships.push({cells,hit:[]});placed=true}}
    if(!placed){ok=false;break}}
  if(ok)return ships}throw E(500,'Не удалось расставить корабли')}
RULES.sea={start(r){const p=shuffle(r.players.slice());r.g={p,turn:0,phase:'place',ready:{},ships:{},shots:{},win:null,last:null};
    for(const u of p){r.g.ships[u]=seaPlace();r.g.shots[u]={}}log(r,'Расставьте корабли: «Перемешать» — новая расстановка, «Готов» — в бой')},
  act(r,uid,b){const g=r.g,a=String(b.a||'');if(a==='resign'){duel(r,uid,a,g);return}
    if(g.phase==='place'){if(a==='shuffle'){if(g.ready[uid])throw E(400,'Вы уже готовы');g.ships[uid]=seaPlace();return}
      if(a==='ready'){g.ready[uid]=true;log(r,`${nm(uid)} готов(а)`);if(g.p.every(p=>g.ready[p])){g.phase='play';log(r,`⚓ Бой! Первым стреляет ${nm(g.p[0])}`)}return}throw E(400,'Сначала расстановка')}
    if(a!=='shoot')throw E(400,'Неизвестный ход');myTurn(g,uid);
    const x=b.x|0,y=b.y|0;if(!inB10(x,y))throw E(400,'Мимо поля');const foe=other(g,uid),S=g.shots[uid];if(S[K(x,y)])throw E(400,'Сюда уже стреляли');
    const ship=g.ships[foe].find(s=>s.cells.some(([a,b2])=>a===x&&b2===y));g.last={by:uid,x,y};
    if(!ship){S[K(x,y)]='m';g.turn^=1;log(r,`${nm(uid)}: ${'АБВГДЕЖЗИК'[x]}${y+1} — мимо`);return}
    ship.hit.push([x,y]);S[K(x,y)]='h';
    if(ship.hit.length===ship.cells.length){for(const [a2,b2] of ship.cells){S[K(a2,b2)]='k';for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){const X=a2+dx,Y=b2+dy;if(inB10(X,Y)&&!S[K(X,Y)])S[K(X,Y)]='m'}}
      log(r,`💥 ${nm(uid)} топит ${ship.cells.length}-палубный корабль!`);
      if(g.ships[foe].every(s=>s.hit.length===s.cells.length)){g.win=uid;r.st='end';log(r,`🏆 ${nm(uid)} потопил(а) весь флот!`)}}
    else log(r,`${nm(uid)}: ${'АБВГДЕЖЗИК'[x]}${y+1} — ранил(а)! Стреляет ещё`)}};
const inB10=(x,y)=>x>=0&&y>=0&&x<10&&y<10;
VIEW.sea=(r,uid)=>{const g=r.g,me=g.p.indexOf(uid),foe=me>=0?g.p[1-me]:g.p[1];
  const foeShips=r.st==='end'?g.ships[foe]:g.ships[foe].filter(s=>s.hit.length===s.cells.length);
  return {p:g.p,turn:g.turn,phase:g.phase,ready:g.ready,win:g.win,last:g.last,me,mine:me>=0?g.ships[uid]:null,myShots:me>=0?g.shots[uid]:{},foeShots:me>=0?g.shots[foe]:{},foeSunk:foeShips,
    left:Object.fromEntries(g.p.map(p=>[p,g.ships[p].filter(s=>s.hit.length<s.cells.length).length]))}};

/* =========== Покер: Техасский холдем. 1000 фишек, блайнды 10/20 (растут каждые 10 раздач),
   фолд, чек, колл, рейз (минимум — прошлый рейз), олл-ин, побочные банки, вскрытие =========== */
KINDS.poker={n:'Покер',min:2,max:8};
const RANKS='23456789TJQKA';
function pkDeck(){const d=[];for(const s of 'shdc')for(let r=2;r<=14;r++)d.push({id:'p'+s+r,s,r});return shuffle(d)}
function eval5(cs){const r=cs.map(c=>c.r).sort((a,b)=>b-a),fl=cs.every(c=>c.s===cs[0].s);let u=[...new Set(r)];
  let st=0;if(u.length===5){if(r[0]-r[4]===4)st=r[0];else if(r.join()==='14,5,4,3,2')st=5}
  const cnt={};r.forEach(x=>cnt[x]=(cnt[x]||0)+1);const grp=Object.entries(cnt).map(([k,v])=>[v,+k]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]);const ks=grp.map(x=>x[1]);
  if(st&&fl)return [8,st];if(grp[0][0]===4)return [7,...ks];if(grp[0][0]===3&&grp[1][0]===2)return [6,...ks];if(fl)return [5,...r];if(st)return [4,st];
  if(grp[0][0]===3)return [3,...ks];if(grp[0][0]===2&&grp[1][0]===2)return [2,...ks];if(grp[0][0]===2)return [1,...ks];return [0,...r]}
const cmpH=(a,b)=>{for(let i=0;i<Math.max(a.length,b.length);i++){if((a[i]||0)!==(b[i]||0))return (a[i]||0)-(b[i]||0)}return 0};
function best7(cs){let best=null;for(let a=0;a<cs.length;a++)for(let b=a+1;b<cs.length;b++){const h=cs.filter((_,i)=>i!==a&&i!==b);const v=eval5(h);if(!best||cmpH(v,best)>0)best=v}return best}
const HANDN=['Старшая карта','Пара','Две пары','Сет','Стрит','Флеш','Фулл-хаус','Каре','Стрит-флеш'];
function pkSeatsIn(g){return g.order.filter(p=>g.chips[p]>0||g.inHand.includes(p))}
function pkNewHand(r){const g=r.g,alive=g.order.filter(p=>g.chips[p]>0);if(alive.length<2){r.st='end';g.win=alive[0];log(r,`🏆 ${nm(alive[0])} забирает все фишки!`);return}
  g.hand++;if(g.hand>1&&(g.hand-1)%10===0){g.sb*=2;g.bb*=2;log(r,`Блайнды растут: ${g.sb}/${g.bb}`)}
  const n=alive.length;if(!g.btn)g.btn=alive[rnd(n)];else{let i=g.order.indexOf(g.btn);for(let k=0;k<g.order.length;k++){i=(i+1)%g.order.length;if(g.chips[g.order[i]]>0){g.btn=g.order[i];break}}}
  g.deck=pkDeck();g.board=[];g.hole={};g.bet={};g.total={};g.folded=[];g.allin=[];g.inHand=alive.slice();g.show=null;g.acted=[];g.street=0;
  for(const p of alive){g.hole[p]=[g.deck.pop(),g.deck.pop()];g.bet[p]=0;g.total[p]=0}
  const bi=alive.indexOf(g.btn),sbP=n===2?g.btn:alive[(bi+1)%n],bbP=alive[(alive.indexOf(sbP)+1)%n];
  const post=(p,a)=>{const x=Math.min(a,g.chips[p]);g.chips[p]-=x;g.bet[p]+=x;g.total[p]+=x;if(!g.chips[p])g.allin.push(p)};post(sbP,g.sb);post(bbP,g.bb);
  g.toCall=g.bb;g.cur=bbP;g.cur=pkNext(g,bbP);g.minRaise=g.bb;g.sbP=sbP;g.bbP=bbP;
  log(r,`Раздача ${g.hand}. Дилер — ${nm(g.btn)}, блайнды ${g.sb}/${g.bb}`);pkSkip(r)}
const pkActive=g=>g.inHand.filter(p=>!g.folded.includes(p)&&!g.allin.includes(p));
function pkNext(g,p){const L=g.inHand,n=L.length;let i=L.indexOf(p);for(let k=0;k<n;k++){i=(i+1)%n;const q=L[i];if(!g.folded.includes(q)&&!g.allin.includes(q))return q}return null}
function pkRoundDone(g){const A=pkActive(g);return A.every(p=>g.acted.includes(p)&&g.bet[p]===g.toCall)}
function pkSkip(r){const g=r.g;
  for(;;){const live=g.inHand.filter(p=>!g.folded.includes(p));if(live.length===1)return pkWin(r,[live]);
    const A=pkActive(g);if(A.length===0||(A.length===1&&g.bet[A[0]]>=g.toCall)||pkRoundDone(g)){if(!pkStreet(r))return;continue}
    if(!A.includes(g.cur))g.cur=pkNext(g,g.cur)||A[0];return}}
function pkStreet(r){const g=r.g;for(const p of g.inHand)g.bet[p]=0;g.toCall=0;g.minRaise=g.bb;g.acted=[];g.street++;
  if(g.street===1){g.deck.pop();g.board.push(g.deck.pop(),g.deck.pop(),g.deck.pop());log(r,'Флоп')}
  else if(g.street===2||g.street===3){g.deck.pop();g.board.push(g.deck.pop());log(r,g.street===2?'Тёрн':'Ривер')}
  else{pkShowdown(r);return false}
  g.cur=pkNext(g,g.btn);return true}
function pkShowdown(r){const g=r.g,live=g.inHand.filter(p=>!g.folded.includes(p));const val={};for(const p of live)val[p]=best7(g.hole[p].concat(g.board));
  /* side pots: every level of what people put in is its own pot */
  const levels=[...new Set(g.inHand.map(p=>g.total[p]).filter(x=>x>0))].sort((a,b)=>a-b);let prev=0;const pots=[];
  for(const L of levels){let amt=0;for(const p of g.inHand)amt+=Math.max(0,Math.min(g.total[p],L)-prev);const who=live.filter(p=>g.total[p]>=L);if(amt)pots.push({amt,who});prev=L}
  const won={};for(const P of pots){if(!P.who.length)continue;let best=null,ws=[];for(const p of P.who){const c=best?cmpH(val[p],best):1;if(c>0){best=val[p];ws=[p]}else if(c===0)ws.push(p)}
    const each=Math.floor(P.amt/ws.length);ws.forEach((p,i)=>{const x=each+(i===0?P.amt-each*ws.length:0);g.chips[p]+=x;won[p]=(won[p]||0)+x})}
  g.show={hands:Object.fromEntries(live.map(p=>[p,{cards:g.hole[p],name:HANDN[val[p][0]]}])),won};
  for(const [p,x] of Object.entries(won))log(r,`💰 ${nm(p)} выигрывает ${x} — ${HANDN[val[p][0]]}`);g.cur=null;g.street=4}
function pkWin(r,[live]){const g=r.g,p=live[0];let pot=0;for(const q of g.inHand)pot+=g.total[q];g.chips[p]+=pot;g.show={hands:{},won:{[p]:pot}};g.cur=null;g.street=4;log(r,`💰 ${nm(p)} забирает банк ${pot} — остальные сбросили`)}
RULES.poker={start(r){const g=r.g={order:shuffle(r.players.slice()),chips:{},hand:0,sb:10,bb:20,btnI:0};for(const p of g.order)g.chips[p]=1000;pkNewHand(r)},
  act(r,uid,b){const g=r.g,a=String(b.a||'');
    if(a==='next'){if(g.street!==4)throw E(400,'Раздача ещё идёт');if(uid!==r.host)throw E(403,'Следующую раздачу начинает хозяин');pkNewHand(r);return}
    if(g.cur!==uid)throw E(400,'Сейчас не ваш ход');const call=g.toCall-g.bet[uid],put=x=>{x=Math.min(x,g.chips[uid]);g.chips[uid]-=x;g.bet[uid]+=x;g.total[uid]+=x;if(!g.chips[uid]&&!g.allin.includes(uid))g.allin.push(uid);return x};
    if(a==='fold'){g.folded.push(uid);log(r,`${nm(uid)}: пас`)}
    else if(a==='check'){if(call>0)throw E(400,'Нужно уравнять '+call);log(r,`${nm(uid)}: чек`)}
    else if(a==='call'){if(call<=0)throw E(400,'Уравнивать нечего — чек');const x=put(call);log(r,`${nm(uid)}: колл ${x}${g.allin.includes(uid)?' (олл-ин)':''}`)}
    else if(a==='raise'||a==='allin'){const max=g.bet[uid]+g.chips[uid];let to=a==='allin'?max:Math.min(max,b.to|0);
      if(to<=g.toCall)throw E(400,'Ставка должна быть больше '+g.toCall);if(to<g.toCall+g.minRaise&&to<max)throw E(400,'Минимальный рейз — до '+(g.toCall+g.minRaise));
      const inc=to-g.toCall;put(to-g.bet[uid]);if(inc>=g.minRaise){g.minRaise=inc;g.acted=[]}g.toCall=Math.max(g.toCall,g.bet[uid]);log(r,`${nm(uid)}: ${g.allin.includes(uid)?'олл-ин':'рейз до'} ${g.bet[uid]}`)}
    else throw E(400,'Неизвестный ход');
    if(!g.acted.includes(uid))g.acted.push(uid);g.cur=pkNext(g,uid);pkSkip(r)}};
VIEW.poker=(r,uid)=>{const g=r.g;let pot=0;for(const p of g.inHand)pot+=g.total[p];
  return {order:g.order,chips:g.chips,bet:g.bet,board:g.board,hole:g.hole[uid]||null,cur:g.cur,toCall:g.toCall,minRaise:g.minRaise,btn:g.btn,sb:g.sb,bb:g.bb,folded:g.folded,allin:g.allin,inHand:g.inHand,
    pot,street:g.street,show:g.show,hand:g.hand,win:g.win||null,counts:Object.fromEntries(g.inHand.filter(p=>!g.folded.includes(p)).map(p=>[p,2]))}};

/* =========== Блэкджек (21) против дилера: ставка, 3:2 за блэкджек, дабл, сплит (один раз, тузы — по одной карте),
   дилер проверяет блэкджек, берёт до 17 и стоит на мягких 17 =========== */
KINDS.bj={n:'Блэкджек',min:1,max:7};
const bjVal=cs=>{let v=0,a=0;for(const c of cs){v+=c.r>=11&&c.r<=13?10:c.r===14?11:c.r;if(c.r===14)a++}while(v>21&&a){v-=10;a--}return {v,soft:a>0}};
const bjBJ=cs=>cs.length===2&&bjVal(cs).v===21;
function bjDeck(){const d=[];for(let k=0;k<6;k++)for(const s of 'shdc')for(let r=2;r<=14;r++)d.push({id:'b'+k+s+r,s,r});return shuffle(d)}
function bjDraw(g){if(g.deck.length<20)g.deck=bjDeck();return g.deck.pop()}
function bjRound(r){const g=r.g;g.phase='bet';g.bets={};g.hands={};g.dealer=[];g.cur=null;g.res=null;log(r,'Делайте ставки')}
function bjDeal(r){const g=r.g;g.phase='play';for(const p of g.order)if(g.bets[p])g.hands[p]=[{cards:[bjDraw(g),bjDraw(g)],bet:g.bets[p],done:false}];g.dealer=[bjDraw(g),bjDraw(g)];
  if(bjBJ(g.dealer)&&(g.dealer[0].r>=10)){log(r,'У дилера блэкджек!');return bjSettle(r)}
  for(const p of Object.keys(g.hands))if(bjBJ(g.hands[p][0].cards)){g.hands[p][0].done=true;log(r,`🂡 ${nm(p)}: блэкджек!`)}
  g.cur=bjNextP(g,null);if(!g.cur)bjDealer(r)}
function bjNextP(g,from){const L=g.order.filter(p=>g.hands[p]);const st=from?L.indexOf(from)+1:0;for(const p of L.slice(st))if(g.hands[p].some(h=>!h.done))return p;return null}
function bjDealer(r){const g=r.g;g.phase='dealer';const any=Object.values(g.hands).some(hs=>hs.some(h=>bjVal(h.cards).v<=21&&!bjBJ(h.cards)));
  if(any)for(;;){const v=bjVal(g.dealer);if(v.v<17)g.dealer.push(bjDraw(g));else break}bjSettle(r)}
function bjSettle(r){const g=r.g,d=bjVal(g.dealer).v,dbj=bjBJ(g.dealer);g.res={};
  for(const [p,hs] of Object.entries(g.hands)){let net=0;for(const h of hs){const v=bjVal(h.cards).v,bj=bjBJ(h.cards)&&hs.length===1;let w;
      if(v>21)w=-h.bet;else if(dbj)w=bj?0:-h.bet;else if(bj)w=Math.floor(h.bet*1.5);else if(d>21||v>d)w=h.bet;else if(v===d)w=0;else w=-h.bet;
      h.res=w;net+=w;g.chips[p]+=h.bet+w}g.res[p]=net;log(r,`${nm(p)}: ${net>0?'+'+net:net<0?net:'ничья'}`)}
  g.phase='done';g.cur=null}
RULES.bj={start(r){const g=r.g={order:r.players.slice(),chips:{},deck:bjDeck(),round:0};for(const p of g.order)g.chips[p]=1000;bjRound(r)},
  act(r,uid,b){const g=r.g,a=String(b.a||'');
    if(a==='bet'){if(g.phase!=='bet')throw E(400,'Ставки уже приняты');const x=b.amt|0;if(x<10||x>g.chips[uid])throw E(400,'Ставка от 10 до '+g.chips[uid]);if(g.bets[uid])throw E(400,'Ставка уже сделана');
      g.bets[uid]=x;g.chips[uid]-=x;log(r,`${nm(uid)} ставит ${x}`);const want=g.order.filter(p=>g.chips[p]+(g.bets[p]||0)>=10);if(want.every(p=>g.bets[p]))bjDeal(r);return}
    if(a==='deal'){if(g.phase!=='bet'||uid!==r.host)throw E(400,'Раздать может хозяин во время ставок');if(!Object.keys(g.bets).length)throw E(400,'Никто не поставил');bjDeal(r);return}
    if(a==='next'){if(g.phase!=='done')throw E(400,'Раунд ещё идёт');if(uid!==r.host)throw E(403,'Следующий раунд начинает хозяин');
      if(!g.order.some(p=>g.chips[p]>=10)){r.st='end';log(r,'Фишки закончились у всех');return}bjRound(r);return}
    if(g.phase!=='play'||g.cur!==uid)throw E(400,'Сейчас не ваш ход');const hs=g.hands[uid],h=hs.find(h=>!h.done);
    if(a==='hit'){h.cards.push(bjDraw(g));const v=bjVal(h.cards).v;if(v>=21){h.done=true;if(v>21)log(r,`${nm(uid)}: перебор (${v})`)}}
    else if(a==='stand'){h.done=true}
    else if(a==='double'){if(h.cards.length!==2)throw E(400,'Удвоить можно только на первых двух картах');if(g.chips[uid]<h.bet)throw E(400,'Не хватает фишек');g.chips[uid]-=h.bet;h.bet*=2;h.cards.push(bjDraw(g));h.done=true;log(r,`${nm(uid)}: дабл`)}
    else if(a==='split'){const [c1,c2]=h.cards;const v=x=>x.r>=10&&x.r<=13?10:x.r;if(hs.length>1||h.cards.length!==2||v(c1)!==v(c2))throw E(400,'Разделить можно только две одинаковые карты, один раз');if(g.chips[uid]<h.bet)throw E(400,'Не хватает фишек');
      g.chips[uid]-=h.bet;const h2={cards:[c2,bjDraw(g)],bet:h.bet,done:false};h.cards=[c1,bjDraw(g)];hs.push(h2);if(c1.r===14){h.done=h2.done=true}log(r,`${nm(uid)}: сплит`)}
    else throw E(400,'Неизвестный ход');
    if(!hs.some(h=>!h.done)){g.cur=bjNextP(g,uid);if(!g.cur)bjDealer(r)}}};
VIEW.bj=(r,uid)=>{const g=r.g;return {order:g.order,chips:g.chips,bets:g.bets,phase:g.phase,cur:g.cur,res:g.res,hands:g.hands,
  dealer:g.phase==='play'||g.phase==='bet'?g.dealer.slice(0,1):g.dealer,dealerHidden:g.phase==='play'?1:0,vals:Object.fromEntries(Object.entries(g.hands).map(([p,hs])=>[p,hs.map(h=>bjVal(h.cards).v)])),
  dval:g.phase==='play'?null:bjVal(g.dealer).v}};
LEAVE.bj=(r,uid)=>{const g=r.g;g.order=g.order.filter(p=>p!==uid);delete g.hands[uid];delete g.bets[uid];if(g.cur===uid){g.cur=bjNextP(g,null);if(!g.cur&&g.phase==='play')bjDealer(r)}if(!g.order.length)r.st='end'};

/* =========== Покер на костях (Генерал): 5 костей, до 3 бросков, 13 строк таблицы, бонус 35 за верх ≥ 63, повторный «Генерал» +100 =========== */
KINDS.yacht={n:'Покер на костях',min:1,max:6};
const YC=['1','2','3','4','5','6','3k','4k','fh','ss','ls','y','ch'];
const YN={'1':'Единицы','2':'Двойки','3':'Тройки','4':'Четвёрки','5':'Пятёрки','6':'Шестёрки','3k':'Тройка','4k':'Каре','fh':'Фулл-хаус','ss':'Малый стрит','ls':'Большой стрит','y':'Генерал','ch':'Шанс'};
function yScore(d,c,joker){const cnt=[0,0,0,0,0,0,0];d.forEach(x=>cnt[x]++);const sum=d.reduce((a,b)=>a+b,0),mx=Math.max(...cnt),u=new Set(d);
  const has=s=>s.every(x=>u.has(x));
  switch(c){case 'y':return mx===5?50:0;case '3k':return mx>=3?sum:0;case '4k':return mx>=4?sum:0;case 'fh':return joker||(cnt.includes(3)&&cnt.includes(2))?25:0;
    case 'ss':return joker||has([1,2,3,4])||has([2,3,4,5])||has([3,4,5,6])?30:0;case 'ls':return joker||has([1,2,3,4,5])||has([2,3,4,5,6])?40:0;case 'ch':return sum;default:return cnt[+c]*(+c)}}
const yTot=s=>{const up=['1','2','3','4','5','6'].reduce((a,k)=>a+(s[k]||0),0);return up+(up>=63?35:0)+YC.slice(6).reduce((a,k)=>a+(s[k]||0),0)+(s.yb||0)};
RULES.yacht={start(r){const g=r.g={order:shuffle(r.players.slice()),turn:0,dice:[1,1,1,1,1],held:[0,0,0,0,0],rolls:0,sheet:{},rollId:0,round:1};for(const p of g.order)g.sheet[p]={};log(r,`Первым бросает ${nm(g.order[0])}`)},
  act(r,uid,b){const g=r.g,a=String(b.a||'');if(g.order[g.turn]!==uid)throw E(400,'Сейчас бросает '+nm(g.order[g.turn]));
    if(a==='roll'){if(g.rolls>=3)throw E(400,'Бросков больше нет — выберите строку');g.dice=g.dice.map((v,i)=>g.rolls&&g.held[i]?v:1+rnd(6));g.rolls++;g.rollId++;return}
    if(a==='hold'){if(!g.rolls||g.rolls>=3)throw E(400,'Сначала бросьте кости');const i=b.i|0;if(i<0||i>4)throw E(400,'Нет такой кости');g.held[i]=g.held[i]?0:1;return}
    if(a==='score'){if(!g.rolls)throw E(400,'Сначала бросьте кости');const c=String(b.c||''),S=g.sheet[uid];if(!YC.includes(c)||S[c]!=null)throw E(400,'Эта строка уже заполнена');
      const yah=new Set(g.dice).size===1,joker=yah&&S.y!=null&&S[String(g.dice[0])]!=null;
      if(yah&&S.y===50){S.yb=(S.yb||0)+100;log(r,`🎲 ${nm(uid)}: ещё один «Генерал»! +100`)}
      S[c]=yScore(g.dice,c,joker);log(r,`${nm(uid)}: ${YN[c]} — ${S[c]}`);
      g.rolls=0;g.held=[0,0,0,0,0];g.turn=(g.turn+1)%g.order.length;if(g.turn===0)g.round++;
      if(g.order.every(p=>YC.every(k=>g.sheet[p][k]!=null))){r.st='end';const t=g.order.map(p=>[p,yTot(g.sheet[p])]).sort((a2,b2)=>b2[1]-a2[1]);g.win=t[0][0];log(r,`🏆 ${nm(t[0][0])} побеждает: ${t[0][1]} очков`)}return}
    throw E(400,'Неизвестный ход')}};
VIEW.yacht=(r,uid)=>{const g=r.g,cur=g.order[g.turn];return {...g,cur,tot:Object.fromEntries(g.order.map(p=>[p,yTot(g.sheet[p])])),
  can:cur===uid&&g.rolls?Object.fromEntries(YC.filter(k=>g.sheet[uid][k]==null).map(k=>[k,yScore(g.dice,k,new Set(g.dice).size===1&&g.sheet[uid].y!=null&&g.sheet[uid][String(g.dice[0])]!=null)])):null,names:YN,cats:YC}};
LEAVE.yacht=(r,uid)=>{const g=r.g;const cur=g.order[g.turn];g.order=g.order.filter(p=>p!==uid);if(!g.order.length){r.st='end';return}g.turn=cur===uid?g.turn%g.order.length:g.order.indexOf(cur);if(cur===uid){g.rolls=0;g.held=[0,0,0,0,0]}};

/* =========== Лжец (Перудо): у каждого 5 костей под стаканом, единицы — джокеры. Ставка — «столько-то костей с таким-то числом»
   на столе. Следующий повышает или говорит «Не верю!». На единицы можно перейти с половины количества, обратно — удвоив +1.
   Проигравший спор теряет кость. Остался с костями один — победил. =========== */
KINDS.liar={n:'Лжец',min:2,max:6};
function lrRoll(g){for(const p of g.order)g.dice[p]=Array.from({length:g.n[p]},()=>1+rnd(6));g.bid=null;g.rollId++}
function lrOk(g,q,f){if(f<1||f>6||q<1)return false;const b=g.bid;if(!b)return f!==1;
  if(b.f===1&&f!==1)return q>=b.q*2+1;if(b.f!==1&&f===1)return q>=Math.ceil(b.q/2);return q>b.q||(q===b.q&&f>b.f)}
RULES.liar={start(r){const g=r.g={order:shuffle(r.players.slice()),n:{},dice:{},cur:null,bid:null,rollId:0,reveal:null,out:[]};for(const p of g.order)g.n[p]=5;lrRoll(g);g.cur=g.order[0];log(r,`Первым ставит ${nm(g.cur)}. Единицы — джокеры`)},
  act(r,uid,b){const g=r.g,a=String(b.a||'');
    if(a==='next'){if(!g.reveal)throw E(400,'Раунд идёт');g.reveal=null;lrRoll(g);return}
    if(g.reveal)throw E(400,'Смотрим результат — нажмите «Дальше»');if(g.cur!==uid)throw E(400,'Сейчас ход: '+nm(g.cur));
    const alive=g.order.filter(p=>g.n[p]>0),nx=p=>{let i=alive.indexOf(p);return alive[(i+1)%alive.length]};
    if(a==='bid'){const q=b.q|0,f=b.f|0;const total=alive.reduce((s,p)=>s+g.n[p],0);if(q>total)throw E(400,'На столе всего '+total+' костей');if(!lrOk(g,q,f))throw E(400,'Ставку нужно повысить');
      g.bid={q,f,by:uid};log(r,`${nm(uid)}: ${q} × «${f===1?'единица':f}»`);g.cur=nx(uid);return}
    if(a==='call'){if(!g.bid)throw E(400,'Ещё нет ставки');const {q,f,by}=g.bid;let cnt=0;for(const p of alive)for(const d of g.dice[p])if(d===f||(f!==1&&d===1))cnt++;
      const lose=cnt>=q?uid:by;g.n[lose]--;g.reveal={dice:{...g.dice},bid:g.bid,cnt,lose,caller:uid};
      log(r,`«Не верю!» — ${nm(uid)}. На столе ${cnt} × «${f===1?'единица':f}». ${nm(lose)} теряет кость`);
      if(!g.n[lose]){g.out.push(lose);log(r,`${nm(lose)} выбывает`)}
      const left=g.order.filter(p=>g.n[p]>0);if(left.length===1){r.st='end';g.win=left[0];log(r,`🏆 ${nm(left[0])} побеждает!`);return}
      g.cur=g.n[lose]?lose:nx(lose);return}
    throw E(400,'Неизвестный ход')}};
VIEW.liar=(r,uid)=>{const g=r.g;return {order:g.order,n:g.n,cur:g.cur,bid:g.bid,mine:g.dice[uid]||[],reveal:g.reveal,rollId:g.rollId,out:g.out,win:g.win||null,total:g.order.reduce((s,p)=>s+g.n[p],0)}};
LEAVE.liar=(r,uid)=>{const g=r.g;g.n[uid]=0;g.order=g.order.filter(p=>p!==uid);const left=g.order.filter(p=>g.n[p]>0);if(left.length<2){r.st='end';g.win=left[0]||null;return}if(g.cur===uid)g.cur=left[0]};

/* =========== Мафия: ночью мафия выбирает жертву, доктор лечит, комиссар проверяет; днём — обсуждение и голосование.
   Мирные побеждают, когда вся мафия раскрыта; мафия — когда её столько же, сколько мирных. Ведущий — сервер. =========== */
KINDS.mafia={n:'Мафия',min:5,max:16};
const ROLEN={maf:'Мафия',don:'Дон мафии',doc:'Доктор',com:'Комиссар',civ:'Мирный житель'};
const isMaf=x=>x==='maf'||x==='don';
function mfNight(r){const g=r.g;g.phase='night';g.day++;g.kill={};g.heal=null;g.check=null;g.donCheck=null;log(r,`🌙 Ночь ${g.day}. Город засыпает, просыпается мафия`)}
function mfNightDone(g){const al=g.alive;const need=al.filter(p=>isMaf(g.role[p]));const mafDone=need.every(p=>g.kill[p]);
  const docDone=!al.some(p=>g.role[p]==='doc')||g.heal;const comDone=!al.some(p=>g.role[p]==='com')||g.check;const donDone=!al.some(p=>g.role[p]==='don')||g.donCheck;return mafDone&&docDone&&comDone&&donDone}
function mfEndNight(r){const g=r.g;const votes={};for(const t of Object.values(g.kill))votes[t]=(votes[t]||0)+1;const top=Object.entries(votes).sort((a,b)=>b[1]-a[1]);
  let victim=top.length&&(top.length===1||top[0][1]>top[1][1])?top[0][0]:(top.length?top[0][0]:null);
  /* if the mafia didn't agree, the don's choice wins */
  const don=g.alive.find(p=>g.role[p]==='don');if(top.length>1&&top[0][1]===top[1][1]&&don&&g.kill[don])victim=g.kill[don];
  g.phase='day';g.votes={};g.lastHeal=g.heal;
  if(victim&&victim!==g.heal){g.alive=g.alive.filter(p=>p!==victim);g.dead.push(victim);log(r,`☀️ Утро. Этой ночью убит(а) ${nm(victim)}`)}
  else log(r,victim?'☀️ Утро. Доктор спас жертву — все живы!':'☀️ Утро. Ночь прошла спокойно');
  mfCheckEnd(r)}
function mfCheckEnd(r){const g=r.g;const m=g.alive.filter(p=>isMaf(g.role[p])).length,c=g.alive.length-m;
  if(!m){r.st='end';g.win='town';log(r,'🎉 Мирные жители победили — вся мафия раскрыта!');return true}
  if(m>=c){r.st='end';g.win='maf';log(r,'🕶 Мафия победила — её столько же, сколько мирных');return true}return false}
RULES.mafia={start(r){const n=r.players.length,p=shuffle(r.players.slice()),mafN=n<=6?1:n<=9?2:n<=12?3:4;const roles=[];
    for(let i=0;i<mafN;i++)roles.push(i===0&&n>=8?'don':'maf');roles.push('doc');if(n>=6)roles.push('com');while(roles.length<n)roles.push('civ');shuffle(roles);
    const g=r.g={role:{},alive:p.slice(),dead:[],day:0,phase:'night',kill:{},votes:{},heal:null,lastHeal:null,check:null,checks:{},donCheck:null,donChecks:{}};p.forEach((u,i)=>g.role[u]=roles[i]);
    log(r,`Роли розданы: мафия — ${mafN}${roles.includes('don')?' (с доном)':''}, доктор${n>=6?', комиссар':''}, остальные — мирные`);mfNight(r)},
  act(r,uid,b){const g=r.g,a=String(b.a||''),t=String(b.t||''),me=g.role[uid];
    if(a==='next'){if(uid!==r.host)throw E(403,'Ведёт хозяин комнаты');if(g.phase==='night'){mfEndNight(r);return}if(g.phase==='day'){g.phase='vote';g.votes={};log(r,'🗳 Голосование: кого выгоняем из города?');return}if(g.phase==='vote'){mfVoteEnd(r);return}return}
    if(!g.alive.includes(uid))throw E(400,'Вы выбыли — можно только наблюдать');
    if(g.phase==='night'){if(!g.alive.includes(t))throw E(400,'Выберите живого игрока');
      if(a==='kill'){if(!isMaf(me))throw E(403,'Вы не мафия');if(isMaf(g.role[t]))throw E(400,'Это свой');g.kill[uid]=t}
      else if(a==='heal'){if(me!=='doc')throw E(403,'Вы не доктор');if(t===g.lastHeal)throw E(400,'Нельзя лечить одного и того же две ночи подряд');g.heal=t}
      else if(a==='check'){if(me!=='com')throw E(403,'Вы не комиссар');if(t===uid)throw E(400,'Себя проверять незачем');g.check=t;g.checks[t]=isMaf(g.role[t])}
      else if(a==='doncheck'){if(me!=='don')throw E(403,'Вы не дон');g.donCheck=t;g.donChecks[t]=g.role[t]==='com'}
      else throw E(400,'Ночью — только действие своей роли');
      if(mfNightDone(g))mfEndNight(r);return}
    if(g.phase==='vote'&&a==='vote'){if(t&&!g.alive.includes(t))throw E(400,'Выберите живого игрока');if(t===uid)throw E(400,'За себя нельзя');g.votes[uid]=t||'skip';
      if(g.alive.every(p=>g.votes[p]))mfVoteEnd(r);return}
    throw E(400,'Сейчас это сделать нельзя')}};
function mfVoteEnd(r){const g=r.g;const c={};for(const t of Object.values(g.votes))if(t!=='skip')c[t]=(c[t]||0)+1;const top=Object.entries(c).sort((a,b)=>b[1]-a[1]);
  if(top.length&&(top.length===1||top[0][1]>top[1][1])){const v=top[0][0];g.alive=g.alive.filter(p=>p!==v);g.dead.push(v);log(r,`⚖️ Город выгоняет ${nm(v)}. Это был(а): ${ROLEN[g.role[v]]}`)}
  else log(r,'⚖️ Город не договорился — никто не выбывает');
  g.lastVote=c;if(!mfCheckEnd(r))mfNight(r)}
VIEW.mafia=(r,uid)=>{const g=r.g,me=g.role[uid],end=r.st==='end';
  return {phase:g.phase,day:g.day,alive:g.alive,dead:g.dead,role:me,roleN:ROLEN[me],roles:end?g.role:Object.fromEntries(Object.entries(g.role).filter(([p,x])=>p===uid||(isMaf(me)&&isMaf(x))||g.dead.includes(p))),
    myAct:g.phase==='night'?(isMaf(me)?g.kill[uid]:me==='doc'?g.heal:me==='com'?g.check:me==='don'?g.donCheck:null):g.votes[uid]||null,
    mafKill:isMaf(me)?g.kill:null,checks:me==='com'?g.checks:null,donChecks:me==='don'?g.donChecks:null,lastHeal:me==='doc'?g.lastHeal:null,
    voted:Object.keys(g.votes),votes:g.phase==='vote'?null:g.lastVote||null,win:g.win||null,roleNames:ROLEN,
    waiting:g.phase==='night'?g.alive.filter(p=>{const x=g.role[p];return isMaf(x)?!g.kill[p]:x==='doc'?!g.heal:x==='com'?!g.check:false}).length:0}};
LEAVE.mafia=(r,uid)=>{const g=r.g;if(g.alive.includes(uid)){g.alive=g.alive.filter(p=>p!==uid);g.dead.push(uid);log(r,`${nm(uid)} был(а): ${ROLEN[g.role[uid]]}`)}mfCheckEnd(r)};

/* =========== Шпион: все, кроме шпиона, знают локацию. Задавайте друг другу вопросы. Можно обвинить игрока — нужно единогласие.
   Шпион может в любой момент назвать локацию. Время раунда — 8 минут. =========== */
KINDS.spy={n:'Шпион',min:3,max:12};
const LOCS=[['Самолёт',['Пилот','Стюардесса','Пассажир эконома','Пассажир бизнеса','Механик','Безбилетник']],['Банк',['Кассир','Охранник','Управляющий','Клиент','Грабитель','Консультант']],
  ['Пляж',['Спасатель','Турист','Продавец мороженого','Фотограф','Серфер','Ребёнок']],['Казино',['Крупье','Охранник','Игрок','Бармен','Менеджер','Шулер']],
  ['Больница',['Хирург','Медсестра','Пациент','Главврач','Терапевт','Санитар']],['Школа',['Учитель','Директор','Ученик','Охранник','Повар столовой','Завуч']],
  ['Подводная лодка',['Капитан','Кок','Акустик','Матрос','Штурман','Механик']],['Космическая станция',['Командир','Инженер','Учёный','Турист','Пилот','Врач']],
  ['Ресторан',['Шеф-повар','Официант','Посетитель','Критик','Музыкант','Бармен']],['Театр',['Актёр','Зритель','Режиссёр','Гардеробщик','Суфлёр','Билетёр']],
  ['Поезд',['Машинист','Проводник','Пассажир','Повар вагона-ресторана','Контролёр','Пограничник']],['Пиратский корабль',['Капитан','Кок','Юнга','Пленник','Боцман','Штурман']],
  ['Полицейский участок',['Детектив','Дежурный','Задержанный','Адвокат','Журналист','Криминалист']],['Цирк',['Клоун','Дрессировщик','Акробат','Фокусник','Зритель','Жонглёр']],
  ['Супермаркет',['Кассир','Охранник','Покупатель','Грузчик','Мерчендайзер','Директор']],['Отель',['Портье','Горничная','Гость','Швейцар','Бармен','Управляющий']],
  ['Военная база',['Генерал','Солдат','Повар','Связист','Разведчик','Медик']],['Киностудия',['Режиссёр','Каскадёр','Звезда','Оператор','Гримёр','Сценарист']],
  ['Посольство',['Посол','Охранник','Секретарь','Турист','Дипломат','Переводчик']],['Университет',['Профессор','Студент','Ректор','Аспирант','Уборщик','Библиотекарь']],
  ['Зоопарк',['Смотритель','Ветеринар','Посетитель','Кассир','Фотограф','Ребёнок']],['Свадьба',['Жених','Невеста','Тамада','Свидетель','Официант','Тёща']],
  ['Спортзал',['Тренер','Новичок','Качок','Администратор','Уборщица','Фитнес-блогер']],['Полярная станция',['Начальник','Метеоролог','Геолог','Повар','Радист','Врач']]];
RULES.spy={start(r){const L=pick(LOCS),p=shuffle(r.players.slice()),spy=pick(p),roles=shuffle(L[1].slice());const g=r.g={loc:L[0],spy,role:{},ends:Date.now()+8*60e3,accused:{},vote:null,win:null,why:'',first:pick(p),locs:LOCS.map(x=>x[0])};
    p.forEach((u,i)=>{if(u!==spy)g.role[u]=roles[i%roles.length]});log(r,`Раунд начался: 8 минут. Первым спрашивает ${nm(g.first)}`)},
  act(r,uid,b){const g=r.g,a=String(b.a||''),t=String(b.t||'');
    if(a==='guess'){if(uid!==g.spy)throw E(403,'Вы не шпион');const ok=String(b.loc||'')===g.loc;r.st='end';g.win=ok?'spy':'town';g.why=ok?`Шпион ${nm(uid)} угадал локацию — «${g.loc}»`:`Шпион ${nm(uid)} назвал «${b.loc}», а это «${g.loc}»`;log(r,(ok?'🕵️ ':'🎉 ')+g.why);return}
    if(a==='accuse'){if(g.vote)throw E(400,'Уже идёт голосование');if(g.accused[uid])throw E(400,'Обвинить можно один раз за раунд');if(t===uid||!r.players.includes(t))throw E(400,'Выберите игрока');
      g.accused[uid]=1;g.vote={by:uid,t,yes:[uid],no:[]};log(r,`☝️ ${nm(uid)} обвиняет ${nm(t)}! Все остальные должны согласиться`);return}
    if(a==='yes'||a==='no'){const v=g.vote;if(!v)throw E(400,'Нет голосования');if(uid===v.t)throw E(400,'Обвиняемый не голосует');if(v.yes.includes(uid)||v.no.includes(uid))throw E(400,'Вы уже проголосовали');
      (a==='yes'?v.yes:v.no).push(uid);if(a==='no'){log(r,`${nm(uid)} не согласен(на) — обвинение снято`);g.vote=null;return}
      if(r.players.filter(p=>p!==v.t).every(p=>v.yes.includes(p))){r.st='end';const caught=v.t===g.spy;g.win=caught?'town':'spy';g.why=caught?`${nm(v.t)} — шпион! Его поймали`:`${nm(v.t)} не шпион. Шпионом был(а) ${nm(g.spy)}`;log(r,(caught?'🎉 ':'🕵️ ')+g.why)}return}
    if(a==='timeup'){if(Date.now()<g.ends-2000)throw E(400,'Время ещё не вышло');if(uid!==r.host)throw E(403,'Нужен хозяин комнаты');g.ends=Date.now()+60e3;g.accused={};log(r,'⏰ Время вышло! Последняя минута — каждый снова может обвинить');return}
    throw E(400,'Неизвестный ход')}};
VIEW.spy=(r,uid)=>{const g=r.g,end=r.st==='end',spy=uid===g.spy;return {spy:end?g.spy:(spy?uid:null),iAmSpy:spy,loc:spy&&!end?null:g.loc,role:g.role[uid]||null,ends:g.ends,vote:g.vote,accused:!!g.accused[uid],
  win:g.win,why:g.why,first:g.first,locs:g.locs,roles:end?g.role:null}};
LEAVE.spy=(r,uid)=>{const g=r.g;if(uid===g.spy){r.st='end';g.win='town';g.why='Шпион ушёл из игры';}else if(g.vote&&g.vote.t===uid)g.vote=null};

/* board games for two: a player leaving gives the win to the other */
for(const k of ['ttt','gomoku','c4','reversi','checkers','chess','sea'])LEAVE[k]=(r,uid)=>{const g=r.g;if(r.st==='play'){g.win=g.p.find(p=>p!==uid)||null;r.st='end'}};
LEAVE.poker=(r,uid)=>{const g=r.g;if(!g.folded.includes(uid))g.folded.push(uid);g.chips[uid]=0;g.order=g.order.filter(p=>p!==uid);
  if(g.cur===uid){g.cur=pkNext(g,uid);pkSkip(r)}if(g.order.filter(p=>g.chips[p]>0).length<2&&g.street===4){r.st='end';g.win=g.order.find(p=>g.chips[p]>0)}};


/* =========== turn timers: nobody can stall a game. When time is up the server makes the move by the rules:
   a random legal move in board games, check/fold in poker, stand in blackjack, the best line in dice…
   Chess and checkers use real clocks: 10 minutes each, time is up — the game is lost. =========== */
const TIMER={};
const CLOCK=10*60e3;
function clockStart(g){g.clock={};for(const p of g.p)g.clock[p]=CLOCK;g.tick=Date.now()}
function clockMove(r,uid){const g=r.g;if(!g.clock)return;const t=Date.now();g.clock[uid]=Math.max(0,g.clock[uid]-(t-g.tick));g.tick=t}
const lose=(r,uid,why)=>{const g=r.g;g.win=other(g,uid);g.why=why;r.st='end';log(r,`⏰ ${why}. Побеждает ${nm(g.win)}`)};
for(const k of ['chess','checkers'])TIMER[k]=r=>{const g=r.g,u=g.p[g.turn];return {who:[u],ms:g.clock?Math.max(0,g.clock[u]-(Date.now()-g.tick)):CLOCK,run:()=>lose(r,u,`У ${nm(u)} закончилось время`)}};
const anyMove=(r,u,b)=>RULES[r.kind].act(r,u,b);
TIMER.ttt=TIMER.gomoku=r=>{const g=r.g,u=g.p[g.turn];return {who:[u],ms:r.kind==='ttt'?30e3:60e3,run:()=>{const e=[];g.b.forEach((c,i)=>c==null&&e.push(i));const i=pick(e);log(r,`⏰ ${nm(u)} не успел(а) — ход сделан случайно`);anyMove(r,u,{a:'move',x:i%g.n,y:Math.floor(i/g.n)})}}};
TIMER.c4=r=>{const g=r.g,u=g.p[g.turn];return {who:[u],ms:40e3,run:()=>{const c=[];for(let x=0;x<7;x++)if(g.b[35+x]==null)c.push(x);log(r,`⏰ ${nm(u)} не успел(а) — ход сделан случайно`);anyMove(r,u,{a:'move',x:pick(c)})}}};
TIMER.reversi=r=>{const g=r.g,u=g.p[g.turn];return {who:[u],ms:60e3,run:()=>{const m=rvMoves(g.b,g.turn);if(!m.length)return;const [x,y]=pick(m);log(r,`⏰ ${nm(u)} не успел(а) — ход сделан случайно`);anyMove(r,u,{a:'move',x,y})}}};
TIMER.sea=r=>{const g=r.g;if(g.phase==='place'){const w=g.p.filter(p=>!g.ready[p]);return {who:w,ms:90e3,run:()=>{for(const p of w)anyMove(r,p,{a:'ready'})}}}
  const u=g.p[g.turn];return {who:[u],ms:45e3,run:()=>{const S=g.shots[u],e=[];for(let x=0;x<10;x++)for(let y=0;y<10;y++)if(!S[K(x,y)])e.push([x,y]);const [x,y]=pick(e);log(r,`⏰ ${nm(u)} не успел(а) — выстрел наугад`);anyMove(r,u,{a:'shoot',x,y})}}};
TIMER.poker=r=>{const g=r.g;if(g.street===4)return {who:[r.host],ms:20e3,run:()=>anyMove(r,r.host,{a:'next'})};const u=g.cur;if(!u)return null;
  return {who:[u],ms:45e3,run:()=>{const call=g.toCall-g.bet[u];log(r,`⏰ ${nm(u)} не успел(а)`);anyMove(r,u,{a:call>0?'fold':'check'})}}};
TIMER.bj=r=>{const g=r.g;if(g.phase==='bet'){const w=g.order.filter(p=>!g.bets[p]&&g.chips[p]>=10);return {who:w,ms:40e3,run:()=>{if(Object.keys(g.bets).length)bjDeal(r);else{for(const p of w)anyMove(r,p,{a:'bet',amt:10})}}}}
  if(g.phase==='play'&&g.cur)return {who:[g.cur],ms:30e3,run:()=>anyMove(r,g.cur,{a:'stand'})};
  if(g.phase==='done')return {who:[r.host],ms:15e3,run:()=>anyMove(r,r.host,{a:'next'})};return null};
TIMER.yacht=r=>{const g=r.g,u=g.order[g.turn];return {who:[u],ms:60e3,run:()=>{if(!g.rolls)anyMove(r,u,{a:'roll'});const S=g.sheet[u],yah=new Set(g.dice).size===1;
  const best=YC.filter(k=>S[k]==null).map(k=>[k,yScore(g.dice,k,yah&&S.y!=null&&S[String(g.dice[0])]!=null)]).sort((a,b)=>b[1]-a[1])[0];log(r,`⏰ ${nm(u)} не успел(а) — выбрана лучшая строка`);anyMove(r,u,{a:'score',c:best[0]})}}};
TIMER.liar=r=>{const g=r.g;if(g.reveal)return {who:[],ms:12e3,run:()=>{g.reveal=null;lrRoll(g)}};const u=g.cur;
  return {who:[u],ms:45e3,run:()=>{log(r,`⏰ ${nm(u)} не успел(а)`);if(g.bid)anyMove(r,u,{a:'call'});else anyMove(r,u,{a:'bid',q:1,f:2})}}};
TIMER.mafia=r=>{const g=r.g;if(g.phase==='night')return {who:g.alive.filter(p=>{const x=g.role[p];return isMaf(x)?!g.kill[p]:x==='doc'?!g.heal:x==='com'?!g.check:false}),ms:60e3,run:()=>mfEndNight(r)};
  if(g.phase==='day')return {who:[],ms:150e3,run:()=>{g.phase='vote';g.votes={};log(r,'🗳 Время обсуждения вышло — голосование')}};
  return {who:g.alive.filter(p=>!g.votes[p]),ms:60e3,run:()=>mfVoteEnd(r)}};
TIMER.spy=r=>{const g=r.g;if(g.vote)return {who:r.players.filter(p=>p!==g.vote.t&&!g.vote.yes.includes(p)&&!g.vote.no.includes(p)),ms:30e3,run:()=>{log(r,'⏰ Не все проголосовали — обвинение снято');g.vote=null}};
  return {who:[],ms:Math.max(0,g.ends-Date.now()),run:()=>{r.st='end';g.win='spy';g.why=`Время вышло — шпион ${nm(g.spy)} не пойман`;log(r,'🕵️ '+g.why)}}};

/* what the bots (bots.js) need to think: the same rule functions the server uses */
const AI={rvFlips,rvMoves,ckCaps,ckLegal,chApply,chLegal,attacked,kingAt,best7,bjVal,yScore,YC,lrOk};
return {KINDS,RULES,VIEW,LEAVE,TIMER,AI};
};
