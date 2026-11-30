/* lets the page bring the Manasenger window to the front when someone calls */
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('mnDesktop',{attention:()=>ipcRenderer.send('mn-attention'),show:()=>ipcRenderer.send('mn-show'),
  sources:()=>ipcRenderer.invoke('mn-sources'),choose:id=>ipcRenderer.send('mn-choose',id),protect:on=>ipcRenderer.send('mn-protect',!!on),
  /* remote control: the system asks the person first; input is passed on only while it is allowed */
  rcText:true,rcAsk:who=>ipcRenderer.invoke('mn-rc-ask',String(who||'')),rcInput:ev=>ipcRenderer.send('mn-rc-input',ev),rcStop:()=>ipcRenderer.send('mn-rc-stop'),
  onRcEnd:cb=>{ipcRenderer.removeAllListeners('mn-rc-ended');ipcRenderer.on('mn-rc-ended',(e,by)=>cb(by))}});
