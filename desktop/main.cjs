const {app,BrowserWindow,WebContentsView,Menu,Tray,nativeImage,dialog,shell,ipcMain,protocol,net,clipboard,screen,globalShortcut} = require('electron');
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const {ORIGIN,workUrl,deepLink,externalUrl,safeFilename}=require('./policy.cjs');
const installSectionRename=require('./section-rename.cjs');
const testing=!app.isPackaged && process.env.WORK_DESKTOP_TEST==='1';
const origin=testing?'http://127.0.0.1:8793':ORIGIN;
app.setName('Udana');
if(!testing)app.setPath('userData',path.join(app.getPath('appData'),'Udana'));
if(testing)app.setPath('userData',path.join(__dirname,'test-profile-'+(process.env.WORK_DESKTOP_RUN||'default').replace(/[^a-z0-9-]/gi,'')));
app.setAppUserModelId('team.work.desktop');
protocol.registerSchemesAsPrivileged([{scheme:'work-shell',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
const statePath=()=>path.join(app.getPath('userData'),'window.json');
let saved={};try{saved=JSON.parse(fs.readFileSync(statePath(),'utf8'));}catch{}
let win,tray,timer,quitting=false,active=null,tabs=[],nextId=0,saveTimer,noticeTimer,previousUser=null,baseline=new Set();
const icon=()=>nativeImage.createFromPath(path.join(__dirname,'assets/udana.png'));
function save(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>{
  if(!win||win.isDestroyed())return;
  const bounds=win.isMaximized()?win.getNormalBounds():win.getBounds();
  Object.assign(saved,{bounds,maximized:win.isMaximized(),urls:tabs.map(t=>t.url).filter(u=>workUrl(u,origin)),active:tabs.findIndex(t=>t.id===active)});
  fs.mkdirSync(app.getPath('userData'),{recursive:true});fs.writeFileSync(statePath(),JSON.stringify(saved));
},250);}
function current(){return tabs.find(t=>t.id===active);}
function layout(){
  if(!win||win.isDestroyed())return;const [width,height]=win.getContentSize();
  for(const t of tabs){t.view.setVisible(t.id===active&&!t.error);if(t.id===active)t.view.setBounds({x:0,y:40,width,height:Math.max(0,height-40)});}
}
function update(){if(win&&!win.isDestroyed()){layout();win.webContents.send('shell-state',{tabs:tabs.map(t=>({id:t.id,title:t.title,loading:t.loading})),active,error:!!current()?.error});save();}}
function select(id){if(!tabs.some(t=>t.id===id))return;active=id;update();current().view.webContents.focus();}
function close(id){
  const index=tabs.findIndex(t=>t.id===id);if(index<0)return;
  if(tabs.length===1){win.close();return;}
  const [tab]=tabs.splice(index,1);win.contentView.removeChildView(tab.view);tab.view.webContents.close();
  if(active===id)active=tabs[Math.min(index,tabs.length-1)].id;update();
}
async function external(raw){
  const url=externalUrl(raw);if(!url)return;
  const result=await dialog.showMessageBox(win,{type:'question',title:'Открыть ссылку',message:'Открыть внешнюю ссылку в браузере?',detail:new URL(url).protocol==='mailto:'?'Почтовая ссылка':new URL(url).hostname,buttons:['Открыть','Отмена'],defaultId:0,cancelId:1,noLink:true});
  if(result.response===0)await shell.openExternal(url);
}
function titleFor(url){try{const u=new URL(url);if(u.pathname==='/login')return 'Вход — Udana';if(u.searchParams.has('task'))return 'Задача — Udana';return ({home:'Главная',mine:'Мои задачи',projects:'Проекты',inbox:'Входящие',portfolios:'Портфели',team:'Команда',search:'Поиск'}[u.searchParams.get('screen')||'home']||'Проект')+' — Udana';}catch{return 'Udana';}}
function add(raw=origin){
  const url=workUrl(raw,origin);if(!url)return;
  if(tabs.length>=8){dialog.showMessageBox(win,{message:'Можно открыть до 8 вкладок. Закрой ненужную вкладку и попробуй ещё раз.'});return;}
  const view=new WebContentsView({webPreferences:{partition:'persist:work',nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false}});
  const tab={id:++nextId,view,url,title:titleFor(url),loading:true,error:false};tabs.push(tab);win.contentView.addChildView(view);active=tab.id;
  const contents=view.webContents;
  contents.setWindowOpenHandler(({url})=>{if(workUrl(url,origin))add(url);else void external(url);return {action:'deny'};});
  contents.on('will-navigate',(event,url)=>{if(!workUrl(url,origin)){event.preventDefault();void external(url);}});
  contents.on('will-redirect',(event,url)=>{if(!workUrl(url,origin))event.preventDefault();});
  contents.on('will-attach-webview',event=>event.preventDefault());
  contents.on('did-start-loading',()=>{tab.loading=true;update();});
  contents.on('did-stop-loading',()=>{tab.loading=false;update();});
  contents.on('did-finish-load',()=>{
    const url=workUrl(contents.getURL(),origin);
    if(url&&new URL(url).origin===origin)void contents.executeJavaScript(`(${installSectionRename})()`).catch(()=>{});
  });
  const navigated=(_event,url)=>{if(workUrl(url,origin)){tab.url=url;tab.title=titleFor(url);tab.error=false;update();}};
  contents.on('did-navigate',navigated);contents.on('did-navigate-in-page',navigated);
  contents.on('did-fail-load',(_event,code,_text,_url,mainFrame)=>{if(mainFrame&&code!==-3){tab.error=true;tab.loading=false;update();}});
  contents.on('render-process-gone',(_event,details)=>{
    tab.error=true;tab.loading=false;update();
    fs.appendFileSync(path.join(app.getPath('userData'),'crashes.log'),JSON.stringify({time:new Date().toISOString(),reason:details.reason,exitCode:details.exitCode})+'\n');
  });
  contents.on('before-input-event',(event,input)=>{
    if(input.type!=='keyDown')return;
    const ctrl=input.control||input.meta;const key=input.key.toLowerCase();
    if(ctrl&&key==='t'){event.preventDefault();add();}
    else if(ctrl&&key==='w'){event.preventDefault();close(tab.id);}
    else if(ctrl&&key==='tab'){event.preventDefault();const i=tabs.findIndex(t=>t.id===active);select(tabs[(i+(input.shift?-1:1)+tabs.length)%tabs.length].id);}
    else if(input.alt&&key==='arrowleft'){event.preventDefault();if(contents.navigationHistory.canGoBack())contents.navigationHistory.goBack();}
    else if(input.alt&&key==='arrowright'){event.preventDefault();if(contents.navigationHistory.canGoForward())contents.navigationHistory.goForward();}
    else if(ctrl&&key==='r'||key==='f5'){event.preventDefault();contents.reload();}
  });
  contents.session.setPermissionRequestHandler((_web,permission,callback)=>callback(permission==='clipboard-sanitized-write'&&workUrl(_web.getURL(),origin)!==null));
  contents.session.setPermissionCheckHandler((_web,permission,requestingOrigin)=>permission==='clipboard-sanitized-write'&&requestingOrigin===origin);
  contents.loadURL(url).catch(()=>{tab.error=true;update();});update();return tab;
}
function navigate(screenName){const t=current();if(t)t.view.webContents.loadURL(origin+'/?screen='+screenName).catch(()=>{});}
function shortcuts(enabled){
  globalShortcut.unregisterAll();if(!enabled)return;
  const okay=globalShortcut.register('CommandOrControl+Shift+N',()=>{
    show();const tab=add(origin+'/?screen=mine');if(!tab)return;
    tab.view.webContents.once('did-finish-load',()=>{
      tab.view.webContents.executeJavaScript(`(()=>{let n=0;const timer=setInterval(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Добавить задачу'));if(button){clearInterval(timer);button.click();}else if(++n>30)clearInterval(timer);},200)})()`).catch(()=>{});
    });
  });
  if(!okay){saved.globalShortcut=false;dialog.showMessageBox(win,{message:'Ctrl+Shift+N уже используется другим приложением. Сочетание Udana не включено.'});}
}
function popupMenu(){
  const c=current()?.view.webContents;
  Menu.buildFromTemplate([
    {label:'Новая вкладка',accelerator:'CmdOrCtrl+T',click:()=>add()},
    {label:'Закрыть вкладку',accelerator:'CmdOrCtrl+W',click:()=>close(active)},
    {type:'separator'},
    {label:'Главная',click:()=>navigate('home')},{label:'Мои задачи',click:()=>navigate('mine')},{label:'Входящие',click:()=>navigate('inbox')},
    {type:'separator'},
    {label:'Назад',enabled:!!c?.navigationHistory.canGoBack(),click:()=>c.navigationHistory.goBack()},
    {label:'Вперёд',enabled:!!c?.navigationHistory.canGoForward(),click:()=>c.navigationHistory.goForward()},
    {label:'Обновить',accelerator:'CmdOrCtrl+R',click:()=>c?.reload()},
    {label:'Масштаб',submenu:[{label:'Увеличить',click:()=>c?.setZoomLevel(c.getZoomLevel()+0.5)},{label:'Уменьшить',click:()=>c?.setZoomLevel(c.getZoomLevel()-0.5)},{label:'Сбросить',click:()=>c?.setZoomLevel(0)}]},
    {label:'Печать',accelerator:'CmdOrCtrl+P',click:()=>c?.print()},
    {label:'Скопировать ссылку для приложения',click:()=>{const url=workUrl(c?.getURL(),origin);if(url)clipboard.writeText('udana://open?url='+encodeURIComponent(url));}},
    {label:'Открыть текущую страницу в браузере',click:()=>{const url=workUrl(c?.getURL(),origin);if(url)void shell.openExternal(url);}},
    {type:'separator'},
    {label:'Сворачивать в трей при закрытии',type:'checkbox',checked:!!saved.closeToTray,click:item=>{saved.closeToTray=item.checked;save();}},
    {label:'Запускать при входе в Windows',type:'checkbox',checked:app.getLoginItemSettings().openAtLogin,enabled:app.isPackaged,click:item=>app.setLoginItemSettings({openAtLogin:item.checked})},
    {label:'Уведомления Udana',type:'checkbox',checked:!!saved.notifications,click:item=>{saved.notifications=item.checked;save();}},
    {label:'Создать задачу из любого окна — Ctrl+Shift+N',type:'checkbox',checked:!!saved.globalShortcut,click:item=>{saved.globalShortcut=item.checked;shortcuts(item.checked);save();}},
    {label:'Pomodoro',submenu:timer?.menu()||[]},
    {label:'О приложении',click:()=>dialog.showMessageBox(win,{title:'Udana',message:'Udana '+app.getVersion(),detail:'Задачи команды. Используется общая веб-версия Udana. Для работы нужен интернет.'})},
    {label:'Выход',click:()=>{quitting=true;app.quit();}},
  ]).popup({window:win});
}
function show(){if(win.isMinimized())win.restore();win.show();win.focus();}
async function poll(){
  const t=current();if(!t||t.error)return;
  try{
    const response=await t.view.webContents.session.fetch(origin+'/api/work',{credentials:'include',cache:'no-store'});
    if(!response.ok){baseline.clear();previousUser=null;tray.setToolTip('Udana');return;}
    const data=await response.json();const notices=(data.inbox||[]).filter(n=>!n.seen&&!n.archived);
    tray.setToolTip('Udana'+(notices.length?' — непрочитанных: '+notices.length:''));
    if(previousUser!==data.me?.id){previousUser=data.me?.id;baseline=new Set((data.inbox||[]).map(n=>n.id));return;}
    if(saved.notifications&&!(timer?.isFocusing()&&saved.pauseDuringFocus!==false)){const {Notification}=require('electron');for(const notice of notices.filter(n=>!baseline.has(n.id)).slice(0,3)){
      const task=data.tasks?.find(t=>t.id===notice.task_id);
      const notification=new Notification({title:'Udana',body:(task?.title||notice.body||'Новое событие').slice(0,180),icon:icon()});
      notification.on('click',()=>{show();add(origin+'/?screen=inbox'+(notice.task_id?'&task='+encodeURIComponent(notice.task_id):''));});notification.show();
    }}
    for(const notice of data.inbox||[])baseline.add(notice.id);
  }catch{}
}
function incoming(raw){const url=deepLink(raw);if(url&&win){show();add(url);}}
const lock=app.requestSingleInstanceLock();
if(!lock)app.quit();else{
  app.on('second-instance',(_event,args)=>{show();const link=args.find(a=>/^(?:udana|work-team):/.test(a));if(link)incoming(link);});
  app.on('open-url',(event,url)=>{event.preventDefault();incoming(url);});
  app.whenReady().then(async()=>{
    protocol.handle('work-shell',request=>{
      const u=new URL(request.url);const allowed=['/shell/index.html','/shell/style.css','/shell/shell.js','/shell/timer.html','/shell/timer.css','/shell/timer.js','/assets/udana.png'];
      if(u.hostname!=='app'||!allowed.includes(u.pathname))return new Response('',{status:404});
      return net.fetch(pathToFileURL(path.join(__dirname,u.pathname.slice(1))).href);
    });
    const displays=screen.getAllDisplays();const b=saved.bounds;
    const valid=b&&[b.x,b.y,b.width,b.height].every(Number.isFinite)&&displays.some(d=>b.x<d.workArea.x+d.workArea.width&&b.y<d.workArea.y+d.workArea.height&&b.x+b.width>d.workArea.x&&b.y+b.height>d.workArea.y);
    win=new BrowserWindow({...(valid?b:{width:1440,height:900}),minWidth:880,minHeight:600,title:'Udana',icon:icon(),backgroundColor:'#202020',show:false,titleBarStyle:'hidden',titleBarOverlay:{color:'#202020',symbolColor:'#cccccc',height:40},webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webviewTag:false}});
    Menu.setApplicationMenu(null);
    win.webContents.on('will-navigate',event=>event.preventDefault());win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    ipcMain.on('shell-action',(event,action,id)=>{
      if(event.sender!==win.webContents||event.senderFrame?.url!=='work-shell://app/shell/index.html')return;
      if(action==='new')add();else if(action==='select')select(id);else if(action==='close')close(id);else if(action==='menu')popupMenu();else if(action==='reload'){const t=current();if(t){t.error=false;t.view.webContents.loadURL(t.url).catch(()=>{t.error=true;update();});update();}}
    });
    await win.loadURL('work-shell://app/shell/index.html');
    const urls=Array.isArray(saved.urls)?saved.urls.filter(u=>workUrl(u,origin)).slice(0,8):[];
    for(const url of urls.length?urls:[origin])add(url);select(tabs[Math.max(0,Math.min(saved.active||0,tabs.length-1))].id);
    if(saved.maximized)win.maximize();win.show();
    win.on('resize',()=>{layout();save();});win.on('move',save);
    win.on('close',event=>{if(!quitting&&saved.closeToTray){event.preventDefault();win.hide();}else{quitting=true;app.quit();}});
    timer=require('./timer.cjs')({icon,parent:win,settings:saved,save});shortcuts(!!saved.globalShortcut);
    tray=new Tray(icon());tray.setToolTip('Udana');tray.on('click',show);
    tray.setContextMenu(Menu.buildFromTemplate([{label:'Открыть Udana',click:show},{label:'Мои задачи',click:()=>{show();navigate('mine');}},{label:'Выход',click:()=>{quitting=true;app.quit();}}]));
    const ses=current().view.webContents.session;
    ses.on('will-download',(_event,item)=>{
      if(testing)item.setSavePath(path.join(__dirname,'../verification/desktop-2026-10-06',safeFilename(item.getFilename())));
      else item.setSaveDialogOptions({title:'Сохранить файл',defaultPath:path.join(app.getPath('downloads'),safeFilename(item.getFilename()))});
      item.on('done',(_event,status)=>{if(status==='interrupted')void dialog.showMessageBox(win,{type:'error',message:'Не удалось скачать файл. Попробуй ещё раз.'});});
    });
    if(app.isPackaged)for(const scheme of ['udana','work-team'])app.setAsDefaultProtocolClient(scheme);
    const initial=process.argv.find(a=>/^(?:udana|work-team):/.test(a));if(initial)incoming(initial);
    noticeTimer=setInterval(()=>void poll(),30000);
    if(testing)require('./tests/runtime.cjs')({app,win,tabs,add,select,close,current,origin,saved,timer,poll,quit:()=>{quitting=true;app.quit();}});
  });
}
app.on('before-quit',()=>{quitting=true;clearInterval(noticeTimer);clearTimeout(saveTimer);globalShortcut.unregisterAll();timer?.dispose();if(tray)tray.destroy();});
