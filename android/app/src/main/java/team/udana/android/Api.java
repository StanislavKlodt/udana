package team.udana.android;

import org.json.*;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.GZIPInputStream;

class Api {
    interface Transport {JSONObject request(String path,JSONObject body)throws Exception;}
    private static volatile Transport testing;
    static void testTransport(Transport transport){if(!BuildConfig.DEBUG)throw new SecurityException("Tests are unavailable in release builds");testing=transport;}
    static class Failure extends IOException {final int status;Failure(int status,String message){super(message);this.status=status;}}
    final LocalStore store;
    Api(LocalStore store){this.store=store;}
    JSONObject request(String path,JSONObject body)throws Exception{
        if(!path.startsWith("/api/"))throw new IllegalArgumentException("Unexpected API path");
        if(BuildConfig.DEBUG&&testing!=null)return testing.request(path,body);
        String before=store.cookie();
        HttpURLConnection connection=(HttpURLConnection)new URL(UrlPolicy.ORIGIN+path).openConnection();
        connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(12000);connection.setReadTimeout(18000);
        connection.setRequestProperty("Accept","application/json");connection.setRequestProperty("Accept-Encoding","gzip");
        if(!before.isEmpty())connection.setRequestProperty("Cookie",before);
        try{
            if(body!=null){connection.setRequestMethod("POST");connection.setDoOutput(true);connection.setRequestProperty("Origin",UrlPolicy.ORIGIN);connection.setRequestProperty("Content-Type","application/json; charset=utf-8");try(OutputStream output=connection.getOutputStream()){output.write(body.toString().getBytes(StandardCharsets.UTF_8));}}
            int status=connection.getResponseCode();InputStream raw=status>=400?connection.getErrorStream():connection.getInputStream();
            String text="";
            if(raw!=null)try(InputStream in="gzip".equalsIgnoreCase(connection.getContentEncoding())?new GZIPInputStream(raw):raw){ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(out.size()>12_000_000)throw new IOException("Слишком большой ответ сервера.");out.write(b,0,n);}text=out.toString(StandardCharsets.UTF_8.name());}
            JSONObject value;try{value=new JSONObject(text);}catch(Exception e){throw new IOException("Сервер временно недоступен. Попробуйте ещё раз.");}
            if(status<200||status>=300)throw new Failure(status,value.optString("error","Не удалось выполнить запрос."));
            if(!store.cookie().equals(before))throw new Failure(409,"Учётная запись изменилась.");
            List<String> cookies=connection.getHeaderFields().get("Set-Cookie");if(cookies==null)cookies=connection.getHeaderFields().get("set-cookie");
            if(cookies!=null)for(String c:cookies)if(c.startsWith("work_session=")){String pair=c.split(";",2)[0];store.cookie(pair.equals("work_session=")?"":pair);}
            return value;
        }finally{connection.disconnect();}
    }
    JSONObject login(String username,String password)throws Exception{return request("/api/auth",Json.object("action","login","username",username,"password",password));}
    JSONObject data()throws Exception{return request("/api/work",null);}
    JSONObject command(String action,JSONObject payload)throws Exception{return request("/api/work",Json.object("action",action,"payload",payload));}
    void flush()throws Exception{
        String owner=store.user();
        for(JSONObject item:store.pending()){
            if(!owner.equals(store.user())||!owner.equals(Json.text(item,"account")))throw new Failure(409,"Учётная запись изменилась. Черновики сохранены.");
            JSONObject p=item.optJSONObject("payload");command(Json.text(item,"action"),p);store.removePending(Json.text(p,"id"));
        }
    }
}
