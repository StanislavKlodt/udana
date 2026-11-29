package team.udana.android;

import org.json.*;
import java.util.*;

final class Json {
    static JSONObject object(Object... pairs) {
        JSONObject o=new JSONObject();
        try { for(int i=0;i<pairs.length;i+=2)o.put((String)pairs[i],pairs[i+1]==null?JSONObject.NULL:pairs[i+1]); }
        catch(JSONException e){throw new IllegalArgumentException(e);} return o;
    }
    static List<JSONObject> list(JSONArray array){List<JSONObject> out=new ArrayList<>();if(array!=null)for(int i=0;i<array.length();i++){JSONObject o=array.optJSONObject(i);if(o!=null)out.add(o);}return out;}
    static List<JSONObject> list(JSONObject o,String key){return list(o==null?null:o.optJSONArray(key));}
    static String text(JSONObject o,String key){return o==null||o.isNull(key)?"":o.optString(key,"");}
    static JSONObject find(JSONObject data,String key,String id){for(JSONObject o:list(data,key))if(id.equals(text(o,"id")))return o;return null;}
    static JSONArray array(List<JSONObject> values){JSONArray out=new JSONArray();for(JSONObject o:values)out.put(o);return out;}
    static JSONObject copy(JSONObject o){try{return new JSONObject(o.toString());}catch(JSONException e){throw new IllegalArgumentException(e);}}
    static void set(JSONObject o,String key,Object value){try{o.put(key,value==null?JSONObject.NULL:value);}catch(JSONException e){throw new IllegalArgumentException(e);}}
}
