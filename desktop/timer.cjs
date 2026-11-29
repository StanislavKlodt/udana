const {BrowserWindow,Notification,ipcMain}=require('electron');const path=require('node:path');
module.exports=function createTimer({icon,parent,settings,save}){
 let window=null,remaining=25*60,running=false,last=Date.now(),interval=null;
 function state(){return {timer:true,remaining,running};}
 function update(){if(window&&!window.isDestroyed())window.webContents.send('shell-state',state());}
 function open(){if(window&&!window.isDestroyed()){window.show();return;}
  window=new BrowserWindow({width:310,height:220,resizable:false,title:'Udana — Pomodoro',icon:icon(),backgroundColor:'#202020',autoHideMenuBar:true,alwaysOnTop:!!settings.timerOnTop,webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webviewTag:false}});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',e=>e.preventDefault());
  window.webContents.once('did-finish-load',update);window.loadURL('work-shell://app/shell/timer.html');window.on('closed',()=>window=null);
 }
 function toggle(){running=!running;last=Date.now();open();update();}
 function stop(){remaining=25*60;running=false;update();}
 ipcMain.on('shell-action',(event,action)=>{
  if(!window||event.sender!==window.webContents||event.senderFrame?.url!=='work-shell://app/shell/timer.html')return;
  if(action==='timer-toggle')toggle();else if(action==='timer-stop')stop();
 });
 interval=setInterval(()=>{if(running){const now=Date.now();const elapsed=Math.floor((now-last)/1000);if(elapsed>0){remaining=Math.max(0,remaining-elapsed);last+=elapsed*1000;}
   if(remaining===0){running=false;remaining=25*60;const notification=new Notification({title:'Udana — Pomodoro',body:'25 минут закончились. Время сделать перерыв.',silent:!settings.timerSound,icon:icon()});notification.on('click',open);notification.show();}
  }update();},1000);
 return {isFocusing:()=>running,menu:()=>[
  {label:'Открыть таймер',click:open},{label:running?'Пауза':'Начать 25 минут',click:toggle},{label:'Сбросить',click:stop},
  {label:'Показывать поверх других окон',type:'checkbox',checked:!!settings.timerOnTop,click:item=>{settings.timerOnTop=item.checked;window?.setAlwaysOnTop(item.checked);save();}},
  {label:'Звук по завершении',type:'checkbox',checked:!!settings.timerSound,click:item=>{settings.timerSound=item.checked;save();}},
  {label:'Приостанавливать уведомления во время фокуса',type:'checkbox',checked:settings.pauseDuringFocus!==false,click:item=>{settings.pauseDuringFocus=item.checked;save();}}
 ],dispose:()=>{clearInterval(interval);window?.destroy();}};
};
