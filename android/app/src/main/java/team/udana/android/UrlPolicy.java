package team.udana.android;

import java.net.*;
import java.nio.charset.StandardCharsets;

final class UrlPolicy {
    static final String ORIGIN=BuildConfig.UDANA_ORIGIN;
    static final String HOST=URI.create(ORIGIN).getHost();
    static String internal(String raw){
        try {
            URI u=new URI(raw);if(u.getUserInfo()!=null||!"https".equalsIgnoreCase(u.getScheme())||u.getPort()!=-1&&u.getPort()!=443)return null;
            String host=u.getHost();if(!HOST.equalsIgnoreCase(host))return null;
            return ORIGIN+(u.getRawPath()==null||u.getRawPath().isEmpty()?"/":u.getRawPath())+(u.getRawQuery()==null?"":"?"+u.getRawQuery())+(u.getRawFragment()==null?"":"#"+u.getRawFragment());
        }catch(Exception e){return null;}
    }
    static String deepLink(String raw){
        try {
            URI u=new URI(raw);if(!("udana".equals(u.getScheme())||"work-team".equals(u.getScheme()))||!"open".equals(u.getHost())||u.getRawQuery()==null)return null;
            for(String pair:u.getRawQuery().split("&")){String[] p=pair.split("=",2);if(p.length==2&&"url".equals(p[0]))return internal(URLDecoder.decode(p[1],StandardCharsets.UTF_8.name()));}
        }catch(Exception ignored){}return null;
    }
    static boolean external(String raw){try{URI u=new URI(raw);return u.getUserInfo()==null&&("https".equals(u.getScheme())||"http".equals(u.getScheme())||"mailto".equals(u.getScheme())||"tel".equals(u.getScheme()));}catch(Exception e){return false;}}
    static String encode(String value){try{return URLEncoder.encode(value,StandardCharsets.UTF_8.name());}catch(Exception e){throw new IllegalArgumentException(e);}}
}
