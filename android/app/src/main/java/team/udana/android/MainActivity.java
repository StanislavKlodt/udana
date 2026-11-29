package team.udana.android;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.*;
import android.os.*;
import android.view.*;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;

public class MainActivity extends Activity {
    LocalStore store;Api api;JSONObject data;JSONObject commentDrafts=new JSONObject();LinearLayout root,body,nav,header;TextView status;
    String screen="mine",project="",task="",query="",taskFilter="Незавершённые";boolean refreshing=false,offline=false;
    final ExecutorService executor=Executors.newSingleThreadExecutor();final Handler handler=new Handler(Looper.getMainLooper());
    private ConnectivityManager connectivity;private ConnectivityManager.NetworkCallback networkCallback;
    private boolean ready=false;private String pendingLink="";
    private final Runnable poll=new Runnable(){public void run(){if(ready&&!store.cookie().isEmpty())refresh(false);handler.postDelayed(this,30000);}};
    @Override public void onCreate(Bundle saved){super.onCreate(saved);store=new LocalStore(this);api=new Api(store);taskFilter=getPreferences(0).getString("filter-"+store.user(),"Незавершённые");if(NoticeJob.isEnabled(this))NoticeJob.enabled(this,true);
        if(saved!=null){screen=saved.getString("screen","mine");project=saved.getString("project","");task=saved.getString("task","");if(store.user().equals(saved.getString("draftOwner","")))try{commentDrafts=new JSONObject(saved.getString("commentDrafts","{}"));}catch(Exception ignored){}}
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,this::back);
        acceptIntent(getIntent());
        if(store.cookie().isEmpty())login();else{data=store.cache();if(data!=null)render();else loading();refresh(true);}
        connectivity=(ConnectivityManager)getSystemService(CONNECTIVITY_SERVICE);networkCallback=new ConnectivityManager.NetworkCallback(){@Override public void onAvailable(Network n){handler.post(()->{if(ready&&!store.cookie().isEmpty())refresh(false);});}};
        connectivity.registerDefaultNetworkCallback(networkCallback);handler.postDelayed(poll,30000);ready=true;
    }
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);acceptIntent(intent);if(data!=null){applyLink();render();}}
    @Override public void onWindowFocusChanged(boolean focus){super.onWindowFocusChanged(focus);if(focus)Ui.darkBars(this);}
    private void acceptIntent(Intent intent){
        if(intent==null)return;
        if(intent.getDataString()!=null){String url=UrlPolicy.deepLink(intent.getDataString());if(url!=null)pendingLink=url;}
        String id=intent.getStringExtra("task_id"),owner=intent.getStringExtra("account");if(id!=null&&store.user().equals(owner))task=id;
    }
    private void applyLink(){if(pendingLink.isEmpty())return;Uri u=Uri.parse(pendingLink);String id=u.getQueryParameter("task"),s=u.getQueryParameter("screen");if(id!=null)task=id;if(s!=null){if(Arrays.asList("mine","projects","inbox","search","home").contains(s))screen=s;else{screen="project";project=s;}}pendingLink="";}
    @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);out.putString("screen",screen);out.putString("project",project);out.putString("task",task);out.putString("draftOwner",store.user());out.putString("commentDrafts",commentDrafts.toString());}
    @Override protected void onResume(){super.onResume();if(ready){String before=store.cookie();store=new LocalStore(this);api=new Api(store);if(!before.equals(store.cookie())){data=null;if(!store.cookie().isEmpty())loading();}if(!store.cookie().isEmpty())refresh(false);else if(data!=null||!before.isEmpty())login();}}
    @Override protected void onDestroy(){ready=false;handler.removeCallbacksAndMessages(null);if(connectivity!=null&&networkCallback!=null)connectivity.unregisterNetworkCallback(networkCallback);executor.shutdownNow();super.onDestroy();}
    // Android 33+ uses the registered OnBackInvokedCallback; this override is for 26–32.
    @android.annotation.SuppressLint("GestureBackNavigation") @Override public void onBackPressed(){back();}
    void back(){if(!task.isEmpty()){task="";render();}else if(screen.equals("project")){screen="projects";render();}else if(!screen.equals("mine")){screen="mine";render();}else finish();}
    void base(){root=Ui.column(this);root.setBackgroundColor(Ui.BG);setContentView(root);
        if(Build.VERSION.SDK_INT>=30)root.setOnApplyWindowInsetsListener((v,i)->{android.graphics.Insets bars=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()),ime=i.getInsets(WindowInsets.Type.ime());v.setPadding(bars.left,bars.top,bars.right,Math.max(bars.bottom,ime.bottom));return i;});
        else root.setFitsSystemWindows(true);
    }
    void loading(){base();Ui.gap(root,70);Ui.heading(root,"Udana");ProgressBar p=new ProgressBar(this);root.addView(p);Ui.heading(root,"Загружаем рабочее пространство…");}
    void login(){data=null;commentDrafts=new JSONObject();store.forgetSession();base();LinearLayout form=Ui.column(this);Ui.pad(form,28,24);ScrollView sc=Ui.scroll(this,form);root.addView(sc,new LinearLayout.LayoutParams(-1,-1));
        Ui.gap(form,32);LinearLayout brand=Ui.row(this);brand.addView(new Ui.Icon(this,"brand",Ui.ACCENT),new LinearLayout.LayoutParams(Ui.dp(this,42),Ui.dp(this,42)));TextView name=Ui.title(this,"Udana",32);brand.addView(name);form.addView(brand);Ui.gap(form,32);form.addView(Ui.title(this,"Вход в команду",26));Ui.gap(form,10);form.addView(Ui.text(this,"Те же логин и пароль, что на компьютере",15,Ui.MUTED));Ui.gap(form,24);
        EditText user=Ui.input(this,"Логин",false);user.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);user.setAutofillHints(View.AUTOFILL_HINT_USERNAME);form.addView(user);Ui.gap(form,12);
        EditText pass=Ui.input(this,"Пароль",false);pass.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);pass.setAutofillHints(View.AUTOFILL_HINT_PASSWORD);form.addView(pass);Ui.gap(form,20);
        Button[] submit=new Button[1];submit[0]=Ui.primary(this,"Войти",()->{
            String u=user.getText().toString().trim(),p=pass.getText().toString();if(u.isEmpty()||p.isEmpty()){Ui.toast(this,"Введите логин и пароль.");return;}submit[0].setEnabled(false);submit[0].setText("Входим…");
            work(()->{JSONObject auth=api.login(u,p);if(auth.optBoolean("mustChange")){store.bind("");return Json.object("mustChange",true);}JSONObject next=api.data();store.bind(Json.text(next.optJSONObject("me"),"id"));store.cache(next);return Json.object("data",next,"mustChange",false);},result->{pass.setText("");if(result.optBoolean("mustChange")){loading();web("/change-password");return;}data=result.optJSONObject("data");task="";screen="mine";taskFilter=getPreferences(0).getString("filter-"+store.user(),"Незавершённые");applyLink();offline=false;render();},error->{submit[0].setEnabled(true);submit[0].setText("Войти");Ui.error(this,error.getMessage());});
        });form.addView(submit[0],new LinearLayout.LayoutParams(-1,Ui.dp(this,52)));Ui.gap(form,18);form.addView(Ui.text(this,"Нет доступа? Попроси администратора команды создать учётную запись.",14,Ui.MUTED));
    }
    <T> void work(Callable<T> action,Consumer<T> done,Consumer<Exception> failed){executor.execute(()->{try{T result=action.call();handler.post(()->{if(!isFinishing()&&!isDestroyed())done.accept(result);});}catch(Exception e){handler.post(()->{if(!isFinishing()&&!isDestroyed())failed.accept(e);});}});}
    void refresh(boolean showErrors){if(refreshing||store.cookie().isEmpty())return;refreshing=true;String cookie=store.cookie();
        work(()->{
            JSONObject next=api.data();String owner=Json.text(next.optJSONObject("me"),"id");if(!cookie.equals(store.cookie()))throw new Api.Failure(409,"Учётная запись изменилась.");store.bind(owner);
            boolean hadPending=!store.pending().isEmpty();String queueError="";try{if(hadPending)api.flush();}catch(Api.Failure e){if(e.status==401)throw e;queueError=e.getMessage();}catch(java.io.IOException e){queueError="Изменения ждут соединения.";}
            if(queueError.isEmpty()&&!store.pending().isEmpty())queueError="Изменения ожидают отправки.";
            if(hadPending)next=api.data();store.cache(next);return Json.object("data",next,"queueError",queueError);
        },result->{refreshing=false;if(!cookie.equals(store.cookie())){refresh(false);return;}boolean changed=data==null||!data.toString().equals(result.optJSONObject("data").toString())||offline;data=result.optJSONObject("data");taskFilter=getPreferences(0).getString("filter-"+store.user(),"Незавершённые");offline=false;applyLink();if(!Json.text(result,"queueError").isEmpty())Ui.toast(this,Json.text(result,"queueError"));if(changed)refreshView();},error->{refreshing=false;if(!cookie.equals(store.cookie())){refresh(false);return;}
            if(error instanceof Api.Failure&&((Api.Failure)error).status==401){store.forgetSession();login();return;}
            if(error instanceof Api.Failure&&((Api.Failure)error).status==403&&data==null){loading();root.addView(Ui.button(this,"Сменить временный пароль",()->web("/change-password")));return;}
            offline=true;if(data==null)data=store.cache();if(data!=null)render();else{loading();root.addView(Ui.button(this,"Повторить",()->refresh(true)));root.addView(Ui.button(this,"Вернуться ко входу",this::login));}
            if(showErrors)Ui.toast(this,error.getMessage()==null?"Нет соединения с сервером.":error.getMessage());
        });
    }
    private void refreshView(){if(!getWindow().getDecorView().hasWindowFocus()||getCurrentFocus() instanceof EditText)return;int y=0;if(body!=null)for(int i=0;i<body.getChildCount();i++)if(body.getChildAt(i) instanceof ScrollView)y=body.getChildAt(i).getScrollY();render();final int previous=y;if(body!=null)for(int i=0;i<body.getChildCount();i++)if(body.getChildAt(i) instanceof ScrollView){ScrollView scroll=(ScrollView)body.getChildAt(i);scroll.post(()->scroll.scrollTo(0,previous));}}
    void render(){if(data==null)return;base();header=Ui.row(this);Ui.pad(header,12,8);
        if(!task.isEmpty()||screen.equals("project")){Button back=Ui.button(this,"‹",this::back);back.setContentDescription("Назад");header.addView(back,new LinearLayout.LayoutParams(Ui.dp(this,46),Ui.dp(this,46)));}
        else header.addView(new Ui.Icon(this,"brand",Ui.ACCENT),new LinearLayout.LayoutParams(Ui.dp(this,34),Ui.dp(this,34)));
        header.addView(Ui.title(this,task.isEmpty()?Screens.title(this):"Задача",22),new LinearLayout.LayoutParams(0,Ui.dp(this,46),1));header.addView(Ui.button(this,"⋯",this::account),new LinearLayout.LayoutParams(Ui.dp(this,48),Ui.dp(this,48)));root.addView(header);
        int count=store.pending().size();status=Ui.text(this,offline?"Без сети · последние загруженные данные":count>0?"Ожидает отправки: "+count:"",12,Ui.MUTED);Ui.pad(status,16,4);if(offline||count>0)root.addView(status);
        Ui.line(root);body=Ui.column(this);root.addView(body,new LinearLayout.LayoutParams(-1,0,1));
        if(!task.isEmpty())TaskScreen.show(this);else Screens.show(this);
        if(task.isEmpty())navigation();
    }
    void navigation(){Ui.line(root);nav=Ui.row(this);String[] keys={"home","mine","projects","inbox","search"},labels={"Главная","Задачи","Проекты","Входящие","Поиск"},icons={"home","tasks","projects","inbox","search"};
        for(int i=0;i<keys.length;i++){final String target=keys[i];boolean selected=screen.equals(target)||target.equals("projects")&&screen.equals("project");LinearLayout item=Ui.column(this);item.setGravity(Gravity.CENTER);Ui.pad(item,0,8);item.addView(new Ui.Icon(this,icons[i],selected?Ui.ACCENT:Ui.MUTED),new LinearLayout.LayoutParams(Ui.dp(this,25),Ui.dp(this,25)));TextView t=Ui.text(this,labels[i],10,selected?Ui.ACCENT:Ui.MUTED);t.setGravity(Gravity.CENTER);item.addView(t);item.setContentDescription(labels[i]);item.setClickable(true);item.setFocusable(true);item.setOnClickListener(v->{screen=target;project="";task="";query="";render();});nav.addView(item,new LinearLayout.LayoutParams(0,Ui.dp(this,62),1));}root.addView(nav);
    }
    void openTask(String id){task=id;((InputMethodManager)getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(root.getWindowToken(),0);render();}
    JSONObject task(String id){JSONObject found=Json.find(data,"tasks",id);if(found!=null)return found;for(JSONObject q:store.pending())if(Json.text(q,"action").equals("task.create")&&id.equals(Json.text(q.optJSONObject("payload"),"id"))){JSONObject p=Json.copy(q.optJSONObject("payload"));try{p.put("author",store.user());p.put("version",0);}catch(Exception ignored){}return p;}return null;}
    List<JSONObject> tasks(){List<JSONObject> out=Json.list(data,"tasks");Set<String> ids=new HashSet<>();for(JSONObject t:out)ids.add(Json.text(t,"id"));for(JSONObject q:store.pending())if(Json.text(q,"action").equals("task.create")){JSONObject p=q.optJSONObject("payload");if(!ids.contains(Json.text(p,"id")))out.add(task(Json.text(p,"id")));}out.removeIf(t->t.optInt("deleted")==1);return out;}
    String member(String id){JSONObject m=Json.find(data,"members",id);return m==null?"Без исполнителя":Json.text(m,"name");}
    String projects(String taskId){List<String> names=new ArrayList<>();for(JSONObject link:Json.list(data,"links"))if(taskId.equals(Json.text(link,"task_id"))){JSONObject p=Json.find(data,"projects",Json.text(link,"project_id"));if(p!=null)names.add(Json.text(p,"name"));}JSONObject t=task(taskId);if(names.isEmpty()&&t!=null){JSONObject p=Json.find(data,"projects",Json.text(t,"project_id"));if(p!=null)names.add(Json.text(p,"name"));}return String.join(" · ",names);}
    void command(String action,JSONObject payload,Runnable done){command(action,payload,done,()->{});}
    void command(String action,JSONObject payload,Runnable done,Runnable failed){if(offline){Ui.toast(this,"Для изменения этой задачи нужно соединение.");failed.run();return;}String owner=store.user(),cookie=store.cookie();Api selected=api;work(()->{if(!cookie.equals(store.cookie()))throw new Api.Failure(409,"Учётная запись изменилась.");return selected.command(action,payload);},r->{if(!owner.equals(store.user())||!cookie.equals(store.cookie()))return;done.run();refresh(true);},e->{failed.run();Ui.error(this,e.getMessage());if(e instanceof Api.Failure&&((Api.Failure)e).status==401){store.forgetSession();login();}else if(e instanceof Api.Failure&&((Api.Failure)e).status==409)refresh(false);});}
    void enqueue(String action,JSONObject payload){store.enqueue(action,payload);Ui.toast(this,offline?"Сохранено на телефоне. Отправим при подключении.":"Сохраняем…");render();refresh(false);}
    void web(String path){Intent i=new Intent(this,WebActivity.class);i.putExtra("url",UrlPolicy.ORIGIN+path);startActivity(i);}
    void account(){String[] options={"Обновить данные","Полная версия Udana","База знаний","Уведомления","О приложении","Выйти"};new AlertDialog.Builder(this).setTitle(member(store.user())).setItems(options,(d,index)->{
        if(index==0)refresh(true);if(index==1)web("/");if(index==2)web("/?screen=knowledge");if(index==3)notifications();if(index==4)Ui.error(this,"Udana "+BuildConfig.VERSION_NAME+"\nОбщая база команды. Без сети доступны загруженные данные и создание задач и комментариев. Остальные изменения требуют соединения.");if(index==5)logout();}).show();}
    void notifications(){boolean enabled=NoticeJob.isEnabled(this);new AlertDialog.Builder(this).setTitle("Уведомления Udana").setMessage("Проверять новые события в фоне? Android выполняет такую проверку примерно раз в 15 минут; доставка не мгновенная.").setPositiveButton(enabled?"Выключить":"Включить",(d,w)->{
        if(!enabled&&Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},8);return;}NoticeJob.enabled(this,!enabled);Ui.toast(this,enabled?"Уведомления выключены":"Фоновая проверка включена");}).setNegativeButton("Отмена",null).show();}
    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results){super.onRequestPermissionsResult(requestCode,permissions,results);if(requestCode==8&&results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED)NoticeJob.enabled(this,true);}
    void logout(){int pending=store.pending().size();new AlertDialog.Builder(this).setTitle("Выйти из Udana?").setMessage(pending>0?"На телефоне есть неотправленные изменения: "+pending+". При выходе они будут удалены. Можно отменить и сначала обновить данные.":"Загруженные данные будут удалены с телефона.").setPositiveButton(pending>0?"Удалить и выйти":"Выйти",(d,w)->{
        NoticeJob.enabled(this,false);String old=store.cookie();work(()->{try{api.request("/api/auth",Json.object("action","logout"));}catch(Exception ignored){}return true;},r->{if(old.equals(store.cookie())||store.cookie().isEmpty()){store.clearAccount();android.webkit.CookieManager.getInstance().removeAllCookies(null);data=null;login();}},e->{store.clearAccount();login();});}).setNegativeButton("Отмена",null).show();}
}
