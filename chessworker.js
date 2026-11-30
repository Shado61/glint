/* The chess bot thinks here, in a separate thread: a strong bot can think a second or two
   without slowing down the messenger for everybody else. */
'use strict';
const {parentPort}=require('worker_threads');
const crypto=require('crypto');
const E=(c,m)=>Object.assign(new Error(m),{code:c});
const M=require('./games2.js')({E,rnd:n=>crypto.randomInt(n),shuffle:a=>a,pick:a=>a[0],nm:u=>u,log:()=>{}});
const B=require('./bots.js')({AI:M.AI,unoPlayable:()=>false,beats:()=>false,durCanAdd:()=>[],durLimit:()=>6,inGame:()=>[]});
parentPort.on('message',({id,g,uid,lvl,info})=>{let a=null;try{a=B.BOT.chess({g},uid,lvl,info)}catch(e){}parentPort.postMessage({id,a})});
