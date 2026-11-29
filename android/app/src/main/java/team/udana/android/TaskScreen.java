package team.udana.android;

import android.content.*;
import android.net.Uri;
import android.text.Html;
import android.text.Editable;
import android.text.TextWatcher;
import android.widget.*;
import org.json.*;

final class TaskScreen {
    static void show(MainActivity a){JSONObject t=a.task(a.task);LinearLayout p=Screens.list(a);if(t==null){Screens.empty(a,p,"Задача не найдена. Обнови данные.");return;}String id=Json.text(t,"id");
        Button complete=Ui.button(a,t.optInt("completed")==1?"✓  Выполнено":"○  Завершить задачу",()->{if(t.optInt("version")==0){Ui.toast(a,"Дождись отправки задачи.");return;}a.command("task.update",Json.object("id",id,"version",t.optInt("version"),"completed",t.optInt("completed")==1?0:1),()->{Json.set(t,"completed",t.optInt("completed")==1?0:1);a.render();});});p.addView(complete);
        TextView title=Ui.title(a,Json.text(t,"title"),25);Ui.pad(title,18,15);p.addView(title);p.addView(Ui.button(a,"Изменить задачу",()->{if(t.optInt("version")==0){Ui.toast(a,"Сначала отправим эту задачу на сервер.");return;}TaskEditor.edit(a,t);}));
        field(a,p,"Исполнитель",a.member(Json.text(t,"assignee")));field(a,p,"Срок",Screens.date(Json.text(t,"due")));field(a,p,"Проекты",a.projects(id).isEmpty()?"Без проекта":a.projects(id));
        JSONObject details=a.data.optJSONObject("taskDetails");details=details==null?null:details.optJSONObject(id);String html=Json.text(details,"descriptionHtml"),description=Json.text(t,"description");
        Ui.heading(p,"Описание");TextView desc=Ui.text(a,description.isEmpty()?"Описания пока нет":description,16,Ui.TEXT);if(!html.isEmpty())desc.setText(Html.fromHtml(html,Html.FROM_HTML_MODE_COMPACT));desc.setTextIsSelectable(true);Ui.pad(desc,18,6);p.addView(desc);
        Ui.heading(p,"Подзадачи");for(JSONObject sub:a.tasks())if(id.equals(Json.text(sub,"parent_id")))Screens.taskRow(a,p,sub);p.addView(Ui.button(a,"＋ Добавить подзадачу",()->TaskEditor.create(a,id)));
        if(details!=null&&!Json.list(details,"attachments").isEmpty()){Ui.heading(p,"Вложения");for(JSONObject f:Json.list(details,"attachments")){if(f.optInt("deleted")==1)continue;String url=Json.text(f,"url");p.addView(Ui.button(a,Json.text(f,"name"),()->{String internal=UrlPolicy.internal(url.startsWith("/")?UrlPolicy.ORIGIN+url:url);if(internal!=null){Intent i=new Intent(a,WebActivity.class);i.putExtra("url",internal);a.startActivity(i);}else if(UrlPolicy.external(url)){Intent i=new Intent(Intent.ACTION_VIEW,Uri.parse(url));try{a.startActivity(i);}catch(Exception e){Ui.toast(a,"Не найдено приложение для этой ссылки.");}}}));}}
        Ui.heading(p,"Комментарии");for(JSONObject c:Json.list(a.data,"comments"))if(id.equals(Json.text(c,"task_id")))comment(a,p,a.member(Json.text(c,"author")),Json.text(c,"body"));
        for(JSONObject q:a.store.pending())if(Json.text(q,"action").equals("comment.create")&&id.equals(Json.text(q.optJSONObject("payload"),"task_id")))comment(a,p,a.member(a.store.user())+" · ожидает отправки",Json.text(q.optJSONObject("payload"),"body"));
        EditText input=Ui.input(a,"Написать комментарий…",true);input.setText(Json.text(a.commentDrafts,id));input.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int st,int c,int after){}public void onTextChanged(CharSequence s,int st,int before,int count){Json.set(a.commentDrafts,id,s.toString());}public void afterTextChanged(Editable e){}});LinearLayout.LayoutParams ip=new LinearLayout.LayoutParams(-1,-2);ip.setMargins(Ui.dp(a,16),Ui.dp(a,8),Ui.dp(a,16),Ui.dp(a,8));p.addView(input,ip);
        p.addView(Ui.button(a,"Отправить комментарий",()->{String text=input.getText().toString().trim();if(text.isEmpty())return;if(text.length()>15000){Ui.toast(a,"Комментарий слишком длинный.");return;}JSONObject payload=Json.object("id",java.util.UUID.randomUUID().toString(),"task_id",id,"body",text);a.store.enqueue("comment.create",payload);a.commentDrafts.remove(id);a.render();a.refresh(false);}));
        p.addView(Ui.button(a,"Открыть полную карточку",()->a.web("/?task="+UrlPolicy.encode(id))));p.addView(Ui.button(a,"Поделиться ссылкой",()->{Intent share=new Intent(Intent.ACTION_SEND);share.setType("text/plain");share.putExtra(Intent.EXTRA_TEXT,Json.text(t,"title")+"\n"+UrlPolicy.ORIGIN+"/?task="+UrlPolicy.encode(id));a.startActivity(Intent.createChooser(share,"Поделиться задачей"));}));Ui.gap(p,20);
    }
    private static void field(MainActivity a,LinearLayout p,String label,String value){TextView t=Ui.text(a,label+"\n"+value,15,Ui.MUTED);Ui.pad(t,18,8);p.addView(t);}
    private static void comment(MainActivity a,LinearLayout p,String name,String body){LinearLayout c=Ui.column(a);Ui.pad(c,18,10);c.addView(Ui.title(a,name,13));TextView text=Ui.text(a,body,15,Ui.TEXT);text.setTextIsSelectable(true);c.addView(text);p.addView(c);Ui.line(p);}
}
