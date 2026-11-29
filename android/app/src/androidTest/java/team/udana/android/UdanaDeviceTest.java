package team.udana.android;

import android.content.*;
import android.graphics.Bitmap;
import android.view.*;
import android.widget.*;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.*;
import org.junit.runner.RunWith;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.Assert.*;
import static androidx.test.espresso.Espresso.onView;
import static androidx.test.espresso.matcher.ViewMatchers.*;
import static androidx.test.espresso.action.ViewActions.*;

@RunWith(AndroidJUnit4.class)
public class UdanaDeviceTest {
    Context context;LocalStore store;JSONObject fixture;Set<String> created;AtomicInteger calls;
    @Before public void setup()throws Exception{
        context=InstrumentationRegistry.getInstrumentation().getTargetContext();store=new LocalStore(context);store.bind("qa-owner");store.clearAccount();store.bind("qa-other");store.clearAccount();store.bind("qa-owner");store.cookie("work_session="+String.join("",Collections.nCopies(64,"a")));
        fixture=Json.object("me",Json.object("id","qa-owner","name","Тестовый профиль"),"members",new JSONArray().put(Json.object("id","qa-owner","name","Тестовый профиль")).put(Json.object("id","qa-other","name","Коллега")),"projects",new JSONArray().put(Json.object("id","qa-project","name","Тестовый проект","color","#FF6B4A","archived",0)),"sections",new JSONArray().put(Json.object("id","qa-section","project_id","qa-project","name","В работе")),"tasks",new JSONArray().put(task("qa-task","Подготовить предложение","qa-owner")).put(task("qa-other-task","Задача коллеги","qa-other")),"links",new JSONArray().put(Json.object("task_id","qa-task","project_id","qa-project","section_id","qa-section")),"comments",new JSONArray(),"inbox",new JSONArray(),"taskDetails",new JSONObject());
        store.cache(fixture);created=new HashSet<>();calls=new AtomicInteger();Api.testTransport((path,body)->{
            synchronized(this){if(body==null)return Json.copy(fixture);if(path.equals("/api/auth"))return Json.object("ok",true);String action=Json.text(body,"action");JSONObject p=body.optJSONObject("payload");calls.incrementAndGet();String id=Json.text(p,"id");if(created.add(id)){if(action.equals("task.create")){JSONObject t=Json.copy(p);Json.set(t,"version",1);Json.set(t,"author","qa-owner");fixture.optJSONArray("tasks").put(t);}if(action.equals("comment.create"))fixture.optJSONArray("comments").put(Json.object("id",id,"author","qa-owner","task_id",Json.text(p,"task_id"),"body",Json.text(p,"body")));}return Json.object("id",id,"created",true);}
        });
    }
    JSONObject task(String id,String title,String assignee){return Json.object("id",id,"title",title,"assignee",assignee,"due",LocalDate.now().toString(),"version",1,"completed",0,"deleted",0,"description","Контекст задачи","priority","normal");}
    @After public void cleanup(){Api.testTransport(null);store.bind("qa-owner");store.clearAccount();store.bind("qa-other");store.clearAccount();}
    @Test public void encryptedStorageAndAccountIsolation()throws Exception{
        String id=UUID.randomUUID().toString();store.enqueue("task.create",Json.object("id",id,"title","Секретный черновик"));LocalStore restored=new LocalStore(context);assertEquals(id,Json.text(restored.pending().get(0).optJSONObject("payload"),"id"));
        File[] files=new File(context.getNoBackupFilesDir(),"udana").listFiles();for(File f:files){String bytes=new String(Files.readAllBytes(f.toPath()),StandardCharsets.ISO_8859_1);assertFalse(bytes.contains("work_session="));assertFalse(bytes.contains("Секретный черновик"));}
        restored.bind("qa-other");assertTrue(restored.pending().isEmpty());assertNull(restored.cache());restored.bind("qa-owner");assertEquals(1,restored.pending().size());assertNotNull(restored.cache());
    }
    @Test public void interruptedReplyReplaysTheSameIdentifier()throws Exception{
        String id=UUID.randomUUID().toString();JSONObject p=Json.object("id",id,"title","Без дублей");store.enqueue("task.create",p);store.enqueue("task.create",p);assertEquals(1,store.pending().size());Set<String> remote=new HashSet<>();AtomicInteger requests=new AtomicInteger();Api.testTransport((path,body)->{String key=Json.text(body.optJSONObject("payload"),"id");remote.add(key);if(requests.incrementAndGet()==1)throw new IOException("simulated response loss");return Json.object("id",key);});
        try{new Api(store).flush();fail();}catch(IOException expected){}assertEquals(1,store.pending().size());new Api(new LocalStore(context)).flush();assertEquals(1,remote.size());assertEquals(2,requests.get());assertTrue(new LocalStore(context).pending().isEmpty());
    }
    @Test public void cachedNativeScreensAndCommentFlow()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            onView(withText("Подготовить предложение")).check(androidx.test.espresso.assertion.ViewAssertions.matches(isDisplayed()));capture("tasks.png");
            scenario.onActivity(a->{a.screen="projects";a.render();});onView(withText("Тестовый проект")).check(androidx.test.espresso.assertion.ViewAssertions.matches(isDisplayed()));capture("projects.png");
            scenario.onActivity(a->a.openTask("qa-task"));onView(withHint("Написать комментарий…")).perform(scrollTo(),replaceText("Комментарий с телефона"),closeSoftKeyboard());onView(withText("Отправить комментарий")).perform(scrollTo(),click());waitForQueue();assertEquals(1,created.size());scenario.onActivity(a->{a.task="qa-task";a.render();});onView(withText("Комментарий с телефона")).perform(scrollTo()).check(androidx.test.espresso.assertion.ViewAssertions.matches(isDisplayed()));capture("task.png");
            scenario.onActivity(a->{a.task="";a.screen="search";a.render();});onView(withHint("Задачи, проекты, сотрудники")).perform(replaceText("предложение"),closeSoftKeyboard());onView(withText("Подготовить предложение")).check(androidx.test.espresso.assertion.ViewAssertions.matches(isDisplayed()));
        }
    }
    @Test public void nativeTaskCreationPersistsAndSynchronizes()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            onView(withText("＋  Новая задача")).perform(click());onView(withHint("Название задачи")).perform(replaceText("Новая задача с Android"),closeSoftKeyboard());onView(withText("Создать")).perform(click());waitForQueue();assertEquals(1,created.size());assertEquals(1,calls.get());scenario.onActivity(a->a.refresh(false));Thread.sleep(200);onView(withText("Новая задача с Android")).check(androidx.test.espresso.assertion.ViewAssertions.matches(isDisplayed()));
        }
    }
    @Test public void refreshPreservesAnUnsentCommentAndSavedFilter()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            scenario.onActivity(a->{a.taskFilter="Все задачи";a.getPreferences(0).edit().putString("filter-qa-owner",a.taskFilter).commit();a.openTask("qa-task");});
            onView(withHint("Написать комментарий…")).perform(scrollTo(),replaceText("Не терять мой текст"),closeSoftKeyboard());
            synchronized(this){fixture.optJSONArray("tasks").getJSONObject(0).put("description","Изменено коллегой");}
            scenario.onActivity(a->a.refresh(false));Thread.sleep(700);
            onView(withHint("Написать комментарий…")).check(androidx.test.espresso.assertion.ViewAssertions.matches(withText("Не терять мой текст")));
            scenario.recreate();scenario.onActivity(a->{assertEquals("Все задачи",a.taskFilter);});onView(withHint("Написать комментарий…")).check(androidx.test.espresso.assertion.ViewAssertions.matches(withText("Не терять мой текст")));
        }
    }
    @Test public void realHttpsApiRejectsInvalidSession()throws Exception{
        Api.testTransport(null);
        try{new Api(store).data();fail("Invalid session accepted");}catch(Api.Failure e){assertEquals(401,e.status);}
    }
    private void waitForQueue()throws Exception{long end=System.currentTimeMillis()+5000;while(System.currentTimeMillis()<end){if(new LocalStore(context).pending().isEmpty())return;Thread.sleep(50);}fail("Queue did not synchronize");}
    private void capture(String name)throws Exception{InstrumentationRegistry.getInstrumentation().waitForIdleSync();Bitmap image=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();assertNotNull(image);File dir=new File(context.getExternalFilesDir(null),"screenshots");dir.mkdirs();try(OutputStream out=new FileOutputStream(new File(dir,name))){image.compress(Bitmap.CompressFormat.PNG,100,out);}image.recycle();}
}
