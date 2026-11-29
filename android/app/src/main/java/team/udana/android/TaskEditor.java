package team.udana.android;

import android.app.*;
import android.widget.*;
import org.json.*;
import java.time.LocalDate;
import java.util.*;

final class TaskEditor {
    static void create(MainActivity a,String parent){show(a,null,parent);}
    static void edit(MainActivity a,JSONObject task){show(a,task,null);}
    private static void show(MainActivity a,JSONObject task,String parent){
        boolean fresh=task==null;LinearLayout form=Ui.column(a);Ui.pad(form,18,10);
        EditText title=Ui.input(a,"Название задачи",false);if(task!=null)title.setText(Json.text(task,"title"));form.addView(title);Ui.gap(form,10);
        List<JSONObject> members=new ArrayList<>();members.add(Json.object("id","","name","Без исполнителя"));members.addAll(Json.list(a.data,"members"));Spinner assignee=spinner(a,members,"name");String assigned=fresh?a.store.user():Json.text(task,"assignee");select(assignee,members,assigned);form.addView(Ui.text(a,"Исполнитель",13,Ui.MUTED));form.addView(assignee);Ui.gap(form,8);
        String[] due={fresh?"":Json.text(task,"due")};Button date=Ui.button(a,due[0].isEmpty()?"Выбрать срок":Screens.date(due[0]),()->{});date.setOnClickListener(v->{LocalDate d=due[0].isEmpty()?LocalDate.now():LocalDate.parse(due[0]);DatePickerDialog picker=new DatePickerDialog(a,(x,y,m,day)->{due[0]=LocalDate.of(y,m+1,day).toString();date.setText(Screens.date(due[0]));},d.getYear(),d.getMonthValue()-1,d.getDayOfMonth());picker.setButton(DatePickerDialog.BUTTON_NEUTRAL,"Без срока",(x,n)->{due[0]="";date.setText("Выбрать срок");});picker.show();});form.addView(date);
        List<JSONObject> projects=new ArrayList<>();projects.add(Json.object("id","","name","Без проекта"));for(JSONObject p:Json.list(a.data,"projects"))if(p.optInt("archived")==0)projects.add(p);Spinner project=spinner(a,projects,"name");select(project,projects,a.project);if(fresh){form.addView(Ui.text(a,"Проект",13,Ui.MUTED));form.addView(project);}
        EditText description=Ui.input(a,"Описание",true);description.setMinLines(3);if(task!=null)description.setText(Json.text(task,"description"));form.addView(description);Ui.gap(form,12);
        String uuid=UUID.randomUUID().toString();AlertDialog dialog=new AlertDialog.Builder(a).setTitle(fresh?"Новая задача":"Изменить задачу").setView(Ui.scroll(a,form)).setNegativeButton("Отмена",null).setPositiveButton(fresh?"Создать":"Сохранить",null).create();
        dialog.setOnShowListener(v->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(b->{String name=title.getText().toString().trim(),desc=description.getText().toString();if(name.isEmpty()){title.setError("Введите название");return;}if(name.length()>300||desc.length()>30000){Ui.toast(a,"Сократите название или описание.");return;}String member=Json.text(members.get(assignee.getSelectedItemPosition()),"id");
            if(fresh){String projectId=Json.text(projects.get(project.getSelectedItemPosition()),"id");JSONObject payload=Json.object("id",uuid,"title",name,"description",desc,"assignee",member.isEmpty()?null:member,"due",due[0].isEmpty()?null:due[0],"project_id",projectId.isEmpty()?null:projectId);if(parent!=null)Json.set(payload,"parent_id",parent);a.store.enqueue("task.create",payload);dialog.dismiss();a.task=uuid;a.render();a.refresh(false);return;}
            JSONObject payload=Json.object("id",Json.text(task,"id"),"version",task.optInt("version"),"title",name,"assignee",member.isEmpty()?null:member);
            if(!desc.equals(Json.text(task,"description"))){Json.set(payload,"description",desc);Json.set(payload,"descriptionHtml",null);}
            boolean changed=!due[0].equals(Json.text(task,"due"));if(changed)Json.set(payload,"due",due[0].isEmpty()?null:due[0]);
            Runnable save=()->{dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);a.command("task.update",payload,dialog::dismiss,()->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true));};
            if(changed){if(a.offline){Ui.toast(a,"Для переноса срока подключись к интернету.");return;}dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);a.work(()->a.api.command("task.schedule-preview",payload),plan->{dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);String signature=Json.text(plan,"signature");if(!signature.isEmpty())Json.set(payload,"dependencyPreview",signature);int count=Json.list(plan,"changes").size();if(count>1)new AlertDialog.Builder(a).setTitle("Перенести зависимые задачи?").setMessage("Будут изменены сроки задач: "+count+". Для подробного плана можно открыть полную карточку.").setPositiveButton("Перенести",(x,n)->save.run()).setNegativeButton("Отмена",null).show();else save.run();},error->{dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);Ui.error(a,error.getMessage());});}else save.run();
        }));dialog.show();
    }
    private static Spinner spinner(MainActivity a,List<JSONObject> values,String key){Spinner s=new Spinner(a);String[] labels=values.stream().map(v->Json.text(v,key)).toArray(String[]::new);ArrayAdapter<String> adapter=new ArrayAdapter<>(a,android.R.layout.simple_spinner_dropdown_item,labels);s.setAdapter(adapter);s.setMinimumHeight(Ui.dp(a,48));return s;}
    private static void select(Spinner spinner,List<JSONObject> values,String id){for(int i=0;i<values.size();i++)if(id.equals(Json.text(values.get(i),"id")))spinner.setSelection(i);}
}
