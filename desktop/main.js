/* Manasenger for computers: the site in its own window, with notifications, camera, microphone and screen sharing.
   Closing the window keeps Manasenger running in the tray, so messages and calls keep coming. */
const {app,BrowserWindow,session,shell,Tray,Menu,desktopCapturer,nativeImage,ipcMain,dialog,globalShortcut,screen}=require('electron');
const path=require('path');
const URL='https://glint-v57l.onrender.com/';
let win=null,tray=null,quitting=false;
if(!app.requestSingleInstanceLock())app.quit();
app.setAppUserModelId('com.manasenger.app'); /* Windows shows notifications under the app's name */
function show(){if(!win)return create();if(win.isMinimized())win.restore();win.show();win.focus()}
function create(){
  win=new BrowserWindow({show:!process.argv.includes('--hidden'),width:1200,height:820,minWidth:380,minHeight:560,backgroundColor:'#1a1b1e',autoHideMenuBar:true,title:'Manasenger',
    icon:path.join(__dirname,'icon.png'),webPreferences:{contextIsolation:true,backgroundThrottling:false,preload:path.join(__dirname,'preload.js')}});
  win.loadURL(URL);
  win.webContents.setWindowOpenHandler(({url})=>{if(!url.startsWith(URL))shell.openExternal(url);return {action:'deny'}});
  win.on('close',e=>{if(!quitting){e.preventDefault();win.hide()}});
  win.webContents.on('did-fail-load',()=>setTimeout(()=>win&&win.loadURL(URL),3000)); /* no internet: try again */
}
app.whenReady().then(()=>{
  const ses=session.defaultSession;
  ses.setPermissionRequestHandler((wc,perm,cb)=>cb(['media','notifications','display-capture','clipboard-sanitized-write','fullscreen','mediaKeySystem'].includes(perm)));
  ses.setPermissionCheckHandler((wc,perm)=>['media','notifications','clipboard-sanitized-write'].includes(perm));
  /* screen sharing: share the whole first screen */
  /* screen sharing: the page shows its own list (whole screen or one window) and tells us which one was chosen */
  ses.setDisplayMediaRequestHandler((req,cb)=>{
    const want=chosenSource;chosenSource=null;
    desktopCapturer.getSources({types:['screen','window']}).then(list=>{
      const s=list.find(x=>x.id===want)||list.find(x=>x.id.startsWith('screen:'))||list[0];
      lastShared=s?{id:s.id,display:String(s.display_id||'')}:null; /* remote control needs to know which screen is shown */
      cb(s?{video:s}:{});
    }).catch(()=>cb({}));
  });
  create();
  tray=new Tray(nativeImage.createFromPath(path.join(__dirname,'icon.png')).resize({width:16,height:16}));
  tray.setToolTip('Manasenger');
  tray.setContextMenu(Menu.buildFromTemplate([{label:'Открыть Manasenger',click:show},{type:'separator'},{label:'Выйти',click:()=>{quitting=true;app.quit()}}]));
  tray.on('click',show);
  setupUpdates();
});
app.on('second-instance',show);
/* updates: the new version downloads by itself and is installed when Manasenger closes;
   if the window is hidden in the tray (nobody is using it), it restarts into the new version right away */
let updateReady=false;
function setupUpdates(){
  if(!app.isPackaged||process.platform==='darwin')return; /* Mac needs a paid signature to update itself */
  let au;try{au=require('electron-updater').autoUpdater}catch(e){return}
  au.autoDownload=true;au.autoInstallOnAppQuit=true;
  au.on('update-downloaded',()=>{updateReady=true;
    if(tray)tray.setToolTip('Manasenger — обновление готово, установится при перезапуске');
    const tryNow=()=>{if(updateReady&&win&&!win.isVisible()){quitting=true;au.quitAndInstall(true,true)}};
    tryNow();setInterval(tryNow,60e3);
  });
  au.on('error',()=>{});
  const check=()=>au.checkForUpdates().catch(()=>{});
  setTimeout(check,15e3);setInterval(check,4*3600e3);
}
/* incoming call: the window comes up on top of everything, even from the tray, and blinks in the taskbar */
ipcMain.on('mn-attention',()=>{show();if(!win)return;win.setAlwaysOnTop(true,'screen-saver');win.moveTop();win.flashFrame(true);setTimeout(()=>{if(win){win.setAlwaysOnTop(false);win.flashFrame(false)}},20000);win.once('focus',()=>{win.flashFrame(false)})});
ipcMain.on('mn-show',show);
/* view-once messages: the window becomes invisible to screenshots and screen recording while one is open */
ipcMain.on('mn-protect',(e,on)=>{if(win)win.setContentProtection(!!on)});
let chosenSource=null,lastShared=null;
ipcMain.handle('mn-sources',async()=>{
  const list=await desktopCapturer.getSources({types:['screen','window'],thumbnailSize:{width:400,height:225},fetchWindowIcons:true});
  return list.filter(s=>!/^Manasenger$/.test(s.name)||s.id.startsWith('screen:')).map(s=>({id:s.id,name:s.name,screen:s.id.startsWith('screen:'),thumb:s.thumbnail.isEmpty()?'':s.thumbnail.toDataURL(),icon:s.appIcon&&!s.appIcon.isEmpty()?s.appIcon.toDataURL():''}));
});
ipcMain.on('mn-choose',(e,id)=>{chosenSource=String(id||'')});
/* start together with the computer, hidden in the tray, so calls and messages come in */
if(app.isPackaged&&process.platform!=='linux')app.setLoginItemSettings({openAtLogin:true,args:['--hidden']});
app.on('activate',show);
app.on('before-quit',()=>{quitting=true});

/* ================= remote control during a call (like AnyDesk) =================
   The person who shows their screen gets a SYSTEM dialog (the web page cannot fake or skip it).
   While control is on: a red frame around the screen, a panel with «Стоп» on top of everything,
   and Ctrl+Alt+Q stops it at once. It also stops by itself after an hour, after 10 minutes without input,
   when the call or the screen sharing ends, or when Manasenger closes. Windows only (mouse and keyboard via SendInput). */
const {spawn}=require('child_process');
const RC={on:false,who:'',ps:null,frame:null,panel:null,disp:null,timer:null,idle:null,held:new Set(),n:0,sec:0};
const VK=(()=>{const m={Enter:13,Escape:27,Backspace:8,Tab:9,Space:32,CapsLock:20,ShiftLeft:160,ShiftRight:161,ControlLeft:162,ControlRight:163,AltLeft:164,AltRight:165,MetaLeft:91,MetaRight:92,ContextMenu:93,
  ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,Insert:45,Delete:46,Home:36,End:35,PageUp:33,PageDown:34,PrintScreen:44,ScrollLock:145,Pause:19,NumLock:144,
  Minus:189,Equal:187,BracketLeft:219,BracketRight:221,Backslash:220,Semicolon:186,Quote:222,Comma:188,Period:190,Slash:191,Backquote:192,IntlBackslash:226,
  NumpadAdd:107,NumpadSubtract:109,NumpadMultiply:106,NumpadDivide:111,NumpadDecimal:110,NumpadEnter:13};
  for(let i=0;i<26;i++)m['Key'+String.fromCharCode(65+i)]=65+i;for(let i=0;i<10;i++){m['Digit'+i]=48+i;m['Numpad'+i]=96+i}for(let i=1;i<=12;i++)m['F'+i]=111+i;return m})();
const EXT=new Set(['ControlRight','AltRight','MetaLeft','MetaRight','ContextMenu','ArrowLeft','ArrowUp','ArrowRight','ArrowDown','Insert','Delete','Home','End','PageUp','PageDown','NumpadDivide','NumpadEnter','PrintScreen']);
const PS_SRC=`$ErrorActionPreference='SilentlyContinue'
Add-Type @"
using System;using System.Runtime.InteropServices;
public class MI{[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint dx,uint dy,int d,UIntPtr e);
[DllImport("user32.dll")]public static extern void keybd_event(byte vk,byte sc,uint f,UIntPtr e);
[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();
[StructLayout(LayoutKind.Sequential)]public struct KI{public ushort vk;public ushort sc;public uint fl;public uint t;public IntPtr x;}
[StructLayout(LayoutKind.Sequential)]public struct MO{public int dx;public int dy;public uint d;public uint fl;public uint t;public IntPtr x;}
[StructLayout(LayoutKind.Explicit)]public struct UN{[FieldOffset(0)]public MO mi;[FieldOffset(0)]public KI ki;}
[StructLayout(LayoutKind.Sequential)]public struct IN{public uint type;public UN u;}
[DllImport("user32.dll")]public static extern uint SendInput(uint n,IN[] i,int s);
public static void U(int c){var a=new IN[2];a[0].type=1;a[0].u.ki.sc=(ushort)c;a[0].u.ki.fl=4;a[1].type=1;a[1].u.ki.sc=(ushort)c;a[1].u.ki.fl=6;SendInput(2,a,Marshal.SizeOf(typeof(IN)));}}
"@
[void][MI]::SetProcessDPIAware()
while(($l=[Console]::In.ReadLine()) -ne $null){$p=$l.Split(' ')
switch($p[0]){'m'{[void][MI]::SetCursorPos([int]$p[1],[int]$p[2])}'b'{[MI]::mouse_event([uint32]$p[1],0,0,0,[UIntPtr]::Zero)}'w'{[MI]::mouse_event(0x0800,0,0,[int]$p[1],[UIntPtr]::Zero)}'h'{[MI]::mouse_event(0x01000,0,0,[int]$p[1],[UIntPtr]::Zero)}'k'{[MI]::keybd_event([byte]$p[1],0,[uint32]$p[2],[UIntPtr]::Zero)}'t'{foreach($c in $p[1].Split(',')){[MI]::U([int]$c)}}}}`;
function rcDisplay(){const all=screen.getAllDisplays();return (lastShared&&all.find(d=>String(d.id)===lastShared.display))||screen.getPrimaryDisplay()}
function rcSend(line){if(RC.ps&&RC.ps.stdin.writable)RC.ps.stdin.write(line+'\n')}
function rcOverlay(){
  const d=RC.disp,b=d.bounds;
  RC.frame=new BrowserWindow({x:b.x,y:b.y,width:b.width,height:b.height,transparent:true,frame:false,focusable:false,skipTaskbar:true,resizable:false,movable:false,hasShadow:false,alwaysOnTop:true,show:false,webPreferences:{contextIsolation:true}});
  RC.frame.setIgnoreMouseEvents(true);RC.frame.setAlwaysOnTop(true,'screen-saver');RC.frame.setContentProtection(true); /* the frame itself is not sent in the picture */
  RC.frame.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<html><body style="margin:0;height:100vh;box-sizing:border-box;border:4px solid #ff3b4a;border-radius:6px;background:transparent"></body></html>'));
  RC.frame.once('ready-to-show',()=>RC.frame&&RC.frame.showInactive());
  const w=420,h=48;
  RC.panel=new BrowserWindow({x:Math.round(b.x+(b.width-w)/2),y:b.y+8,width:w,height:h,frame:false,transparent:true,skipTaskbar:true,resizable:false,alwaysOnTop:true,show:false,focusable:true,webPreferences:{contextIsolation:true}});
  RC.panel.setAlwaysOnTop(true,'screen-saver');RC.panel.setContentProtection(true);
  const who=String(RC.who).replace(/[<>&"]/g,'');
  RC.panel.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(`<html><body style="margin:0;font:600 14px system-ui,sans-serif;-webkit-user-select:none"><div style="display:flex;align-items:center;gap:10px;height:44px;padding:0 6px 0 14px;border-radius:22px;background:#d92c3a;color:#fff;box-shadow:0 4px 18px rgba(0,0,0,.35)"><span style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🖱 ${who} управляет компьютером</span><small style="opacity:.8">Ctrl+Alt+Q</small><button onclick="document.title='stop'" style="border:0;border-radius:16px;padding:8px 16px;font:700 14px system-ui;background:#fff;color:#d92c3a;cursor:pointer">Стоп</button></div></body></html>`));
  RC.panel.once('ready-to-show',()=>RC.panel&&RC.panel.showInactive());
  RC.panel.on('page-title-updated',(e,t)=>{if(t==='stop')rcStop('host')});
}
function rcStop(by){
  if(!RC.on)return;RC.on=false;
  for(const k of RC.held){const p=k.split(':');if(p[0]==='k')rcSend(`k ${p[1]} ${(+p[2])|2}`);else rcSend('b '+p[1])}RC.held.clear(); /* nothing stays pressed */
  clearTimeout(RC.timer);clearTimeout(RC.idle);try{globalShortcut.unregister('Control+Alt+Q')}catch(e){}
  setTimeout(()=>{try{RC.ps&&RC.ps.kill()}catch(e){}RC.ps=null},300);
  [RC.frame,RC.panel].forEach(w=>{try{w&&!w.isDestroyed()&&w.close()}catch(e){}});RC.frame=RC.panel=null;
  if(by!=='page'&&win&&!win.isDestroyed())win.webContents.send('mn-rc-ended',by||'host');
}
ipcMain.handle('mn-rc-ask',async(e,who)=>{
  if(process.platform!=='win32')return {ok:false,why:'Управление пока работает только с Manasenger для Windows'};
  if(RC.on)return {ok:false,why:'Управление уже идёт'};
  if(!lastShared||!lastShared.id.startsWith('screen:'))return {ok:false,why:'Чтобы дать управление, покажите весь экран, а не одно окно'};
  RC.who=String(who||'Собеседник').slice(0,40);
  const r=await dialog.showMessageBox(win,{type:'warning',buttons:['Разрешить управление','Отклонить'],defaultId:1,cancelId:1,noLink:true,title:'Manasenger — управление компьютером',
    message:`${RC.who} просит управлять вашим компьютером`,detail:'Он сможет двигать мышь, нажимать и печатать на этом компьютере, пока идёт звонок.\n\nОстановить можно в любой момент: кнопка «Стоп» вверху экрана или Ctrl+Alt+Q.\nРазрешайте только тем, кому доверяете.'});
  if(r.response!==0)return {ok:false,why:'Отклонено'};
  RC.disp=rcDisplay();
  /* the helper gets its program as -EncodedCommand; stdin carries only the input events, one per line */
  RC.ps=spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand',Buffer.from(PS_SRC.replace(/\r?\n/g,'\r\n'),'utf16le').toString('base64')],{windowsHide:true,stdio:['pipe','ignore','ignore']});
  RC.ps.on('exit',()=>{if(RC.on)rcStop('error')});RC.ps.stdin.on('error',()=>{});
  RC.on=true;RC.n=0;RC.sec=Date.now();rcOverlay();
  try{globalShortcut.register('Control+Alt+Q',()=>rcStop('hotkey'))}catch(e){}
  RC.timer=setTimeout(()=>rcStop('timeout'),60*60e3);
  RC.idle=setTimeout(()=>rcStop('idle'),10*60e3);
  return {ok:true};
});
ipcMain.on('mn-rc-stop',()=>rcStop('page'));
ipcMain.on('mn-rc-input',(e,ev)=>{
  if(!RC.on||!ev||typeof ev!=='object')return;
  const t=Date.now();if(t-RC.sec>1000){RC.sec=t;RC.n=0}if(++RC.n>400)return; /* no floods */
  clearTimeout(RC.idle);RC.idle=setTimeout(()=>rcStop('idle'),10*60e3);
  const b=RC.disp.bounds,sf=RC.disp.scaleFactor||1,num=v=>Math.min(1,Math.max(0,+v||0));
  const px=v=>Math.round((b.x+num(v)*b.width)*sf),py=v=>Math.round((b.y+num(v)*b.height)*sf);
  const BTN={0:[2,4],1:[32,64],2:[8,16]};
  switch(ev.k){
    case 'm':rcSend(`m ${px(ev.x)} ${py(ev.y)}`);break;
    case 'd':case 'u':{const f=BTN[ev.b|0];if(!f)break;if(ev.x!=null)rcSend(`m ${px(ev.x)} ${py(ev.y)}`);rcSend('b '+(ev.k==='d'?f[0]:f[1]));
      if(ev.k==='d')RC.held.add('b:'+f[1]);else RC.held.delete('b:'+f[1]);break}
    case 'w':{const dy=Math.max(-1200,Math.min(1200,Math.round(-(+ev.dy||0)))),dx=Math.max(-1200,Math.min(1200,Math.round(+ev.dx||0)));if(dy)rcSend('w '+dy);if(dx)rcSend('h '+dx);break}
    /* text typed on a phone keyboard, in any language: sent as Unicode characters (UTF-16 units) */
    case 't':{const t=String(ev.s||'').slice(0,200);if(!t)break;const u=[];for(let i=0;i<t.length;i++){const c=t.charCodeAt(i);if(c>=32||c===9)u.push(c)}if(u.length)rcSend('t '+u.join(','));break}
    case 'kd':case 'ku':{const vk=VK[String(ev.code||'')];if(!vk)break;const fl=(EXT.has(ev.code)?1:0)|(ev.k==='ku'?2:0);rcSend(`k ${vk} ${fl}`);
      if(ev.k==='kd')RC.held.add('k:'+vk+':'+(fl&1));else RC.held.delete('k:'+vk+':'+(fl&1));break}
  }
});
app.on('will-quit',()=>{rcStop('quit');try{globalShortcut.unregisterAll()}catch(e){}});
