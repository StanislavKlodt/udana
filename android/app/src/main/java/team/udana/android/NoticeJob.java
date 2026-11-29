package team.udana.android;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.*;
import org.json.*;
import java.util.*;

public class NoticeJob extends JobService {
    private static final int ID=3701;private volatile boolean stopped=false;
    static boolean isEnabled(Context c){return c.getSharedPreferences("notices",0).getBoolean("enabled",false);}
    static void enabled(Context c,boolean value){c.getSharedPreferences("notices",0).edit().putBoolean("enabled",value).apply();JobScheduler scheduler=(JobScheduler)c.getSystemService(JOB_SCHEDULER_SERVICE);if(value){JobInfo job=new JobInfo.Builder(ID,new ComponentName(c,NoticeJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15*60*1000L,5*60*1000L).build();scheduler.schedule(job);}else{scheduler.cancel(ID);((NotificationManager)c.getSystemService(NOTIFICATION_SERVICE)).cancelAll();}}
    @Override public boolean onStartJob(JobParameters params){stopped=false;new Thread(()->{try{
        LocalStore store=new LocalStore(this);String cookie=store.cookie(),owner=store.user();if(!isEnabled(this)||cookie.isEmpty()||owner.isEmpty())return;JSONObject data=new Api(store).data();if(!owner.equals(Json.text(data.optJSONObject("me"),"id")))return;
        Set<String> previous=store.notices(),current=new HashSet<>();boolean initialized=store.noticeInitialized();NotificationManager manager=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);manager.createNotificationChannel(new NotificationChannel("updates","Обновления задач",NotificationManager.IMPORTANCE_DEFAULT));
        for(JSONObject n:Json.list(data,"inbox")){String id=Json.text(n,"id");current.add(id);if(!initialized||previous.contains(id)||n.optInt("seen")==1||n.optInt("archived")==1||stopped)continue;LocalStore fresh=new LocalStore(this);if(!isEnabled(this)||!cookie.equals(fresh.cookie())||!owner.equals(fresh.user()))return;
            String task=Json.text(n,"task_id");JSONObject t=Json.find(data,"tasks",task);String title=t==null?"Udana":Json.text(t,"title");Intent open=new Intent(this,MainActivity.class).putExtra("task_id",task).putExtra("account",owner);PendingIntent pending=PendingIntent.getActivity(this,id.hashCode(),open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
            Notification publicNotice=new Notification.Builder(this,"updates").setSmallIcon(R.drawable.notification_icon).setContentTitle("Udana").setContentText("Новое обновление задачи").build();
            Notification notification=new Notification.Builder(this,"updates").setSmallIcon(R.drawable.notification_icon).setContentTitle(title).setContentText(Json.text(n,"body")).setContentIntent(pending).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(publicNotice).build();
            if(Build.VERSION.SDK_INT<33||checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)==android.content.pm.PackageManager.PERMISSION_GRANTED)manager.notify(id.hashCode(),notification);
        }
        if(cookie.equals(new LocalStore(this).cookie()))store.notices(current);
    }catch(Exception ignored){}finally{jobFinished(params,false);}},"Udana-notices").start();return true;}
    @Override public boolean onStopJob(JobParameters params){stopped=true;return true;}
}
