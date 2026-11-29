package team.udana.android;

import android.content.Context;
import android.security.keystore.*;
import android.util.AtomicFile;
import org.json.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.*;

final class LocalStore {
    private final File directory;
    private final String alias;
    private JSONObject session;
    LocalStore(Context context){
        directory=new File(context.getNoBackupFilesDir(),"udana");directory.mkdirs();alias=context.getPackageName()+".local.v1";
        session=read("session");if(session==null)session=new JSONObject();
    }
    private SecretKey key()throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(!ks.containsAlias(alias)){
            KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());g.generateKey();
        }
        return (SecretKey)ks.getKey(alias,null);
    }
    private synchronized JSONObject read(String name){
        try(InputStream input=new FileInputStream(new File(directory,name+".enc"))){
            byte[] iv=new byte[12];if(input.read(iv)!=12)return null;
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,iv));
            ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] b=new byte[8192];int n;while((n=input.read(b))!=-1)out.write(b,0,n);
            return new JSONObject(new String(c.doFinal(out.toByteArray()),StandardCharsets.UTF_8));
        }catch(Exception ignored){return null;}
    }
    private synchronized void write(String name,JSONObject value){
        AtomicFile file=new AtomicFile(new File(directory,name+".enc"));FileOutputStream output=null;
        try{
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
            output=file.startWrite();output.write(c.getIV());output.write(c.doFinal(value.toString().getBytes(StandardCharsets.UTF_8)));file.finishWrite(output);
        }catch(Exception e){if(output!=null)file.failWrite(output);throw new IllegalStateException("Не удалось сохранить данные на телефоне.",e);}
    }
    synchronized String cookie(){return Json.text(session,"cookie");}
    synchronized String user(){return Json.text(session,"user");}
    synchronized void cookie(String cookie){session=Json.object("cookie",cookie,"user",user());write("session",session);}
    synchronized void bind(String id){session=Json.object("cookie",cookie(),"user",id);write("session",session);}
    synchronized void forgetSession(){session=Json.object("cookie","","user",user());write("session",session);}
    private String accountFile(String kind){String id=user();if(id.isEmpty())throw new IllegalStateException("Войдите в Udana.");return kind+"-"+UUID.nameUUIDFromBytes(id.getBytes(StandardCharsets.UTF_8));}
    synchronized JSONObject cache(){return user().isEmpty()?null:read(accountFile("cache"));}
    synchronized void cache(JSONObject data){if(!user().equals(Json.text(data.optJSONObject("me"),"id")))throw new IllegalStateException("Учётная запись изменилась.");write(accountFile("cache"),data);}
    synchronized List<JSONObject> pending(){JSONObject q=user().isEmpty()?null:read(accountFile("queue"));return Json.list(q,"items");}
    synchronized void enqueue(String action,JSONObject payload){
        List<JSONObject> q=pending();String id=Json.text(payload,"id");
        for(JSONObject o:q)if(id.equals(Json.text(o.optJSONObject("payload"),"id")))return;
        q.add(Json.object("action",action,"payload",payload,"created",java.time.Instant.now().toString(),"account",user()));write(accountFile("queue"),Json.object("items",Json.array(q)));
    }
    synchronized void removePending(String id){List<JSONObject> q=pending();q.removeIf(o->id.equals(Json.text(o.optJSONObject("payload"),"id")));write(accountFile("queue"),Json.object("items",Json.array(q)));}
    synchronized void clearAccount(){if(!user().isEmpty()){new AtomicFile(new File(directory,accountFile("queue")+".enc")).delete();new AtomicFile(new File(directory,accountFile("cache")+".enc")).delete();new AtomicFile(new File(directory,accountFile("notices")+".enc")).delete();}forgetSession();}
    synchronized Set<String> notices(){JSONObject x=user().isEmpty()?null:read(accountFile("notices"));Set<String> ids=new HashSet<>();if(x!=null){JSONArray a=x.optJSONArray("ids");if(a!=null)for(int i=0;i<a.length();i++)ids.add(a.optString(i));}return ids;}
    synchronized boolean noticeInitialized(){return !user().isEmpty()&&read(accountFile("notices"))!=null;}
    synchronized void notices(Set<String> ids){write(accountFile("notices"),Json.object("ids",new JSONArray(ids)));}
}
