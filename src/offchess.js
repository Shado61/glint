/* Manasenger — the chess bot's thinking thread for games without internet (same engine as the server's chessworker.js). */
const makeGames=require('../games2.js'),makeBots=require('../bots.js');
const E=(c,m)=>new Error(m);
const M=makeGames({E,rnd:n=>Math.floor(Math.random()*n),shuffle:a=>a,pick:a=>a[0],nm:u=>u,log:()=>{}});
const B=makeBots({AI:M.AI,unoPlayable:()=>false,beats:()=>false,durCanAdd:()=>[],durLimit:()=>6,inGame:()=>[]});
self.onmessage=e=>{const {id,g,uid,lvl,info}=e.data;let a=null;try{a=B.BOT.chess({g},uid,lvl,info)}catch(x){}self.postMessage({id,a})};
