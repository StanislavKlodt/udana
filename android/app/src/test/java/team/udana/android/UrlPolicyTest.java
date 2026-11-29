package team.udana.android;
import org.junit.Test;
import static org.junit.Assert.*;
public class UrlPolicyTest {
    @Test public void onlyExactHttpsOriginIsInternal(){assertEquals(UrlPolicy.ORIGIN+"/?task=a",UrlPolicy.internal(UrlPolicy.ORIGIN+"/?task=a"));for(String u:new String[]{UrlPolicy.ORIGIN+".evil.com/",UrlPolicy.ORIGIN.replace("https:","http:")+"/",UrlPolicy.ORIGIN.replace("https://","https://user:password@")+"/","file:///data/secret","javascript:alert(1)",UrlPolicy.ORIGIN+":444/"})assertNull(u,UrlPolicy.internal(u));}
    @Test public void linksPreserveTaskAndFragment(){String target=UrlPolicy.ORIGIN+"/?task=123#comments";assertEquals(target,UrlPolicy.internal(target));assertEquals(target,UrlPolicy.deepLink("udana://open?url="+UrlPolicy.encode(target)));assertEquals(target,UrlPolicy.deepLink("work-team://open?url="+UrlPolicy.encode(target)));assertNull(UrlPolicy.deepLink("udana://open?url=https://evil.com"));}
    @Test public void systemHandlersCannotRunArbitraryProtocols(){assertFalse(UrlPolicy.external("intent://anything"));assertFalse(UrlPolicy.external("file:///private"));assertFalse(UrlPolicy.external("javascript:alert(1)"));assertTrue(UrlPolicy.external("https://example.com/"));assertTrue(UrlPolicy.external("mailto:team@example.com"));}
}
