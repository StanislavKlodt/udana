package team.udana.android;

import android.app.*;
import android.content.*;
import android.graphics.Bitmap;
import android.net.Uri;
import android.net.http.SslError;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.*;

public class WebActivity extends Activity {
    private WebView web;private LocalStore store;private ProgressBar progress;private LinearLayout error;private ValueCallback<Uri[]> picker;
    @Override public void onCreate(Bundle state){super.onCreate(state);store=new LocalStore(this);String target=UrlPolicy.internal(getIntent().getStringExtra("url"));if(target==null){finish();return;}
        LinearLayout root=Ui.column(this);root.setBackgroundColor(Ui.BG);root.setFitsSystemWindows(true);setContentView(root);
        LinearLayout bar=Ui.row(this);bar.addView(Ui.button(this,"‹ Назад",this::finish));bar.addView(Ui.title(this,"Udana",18),new LinearLayout.LayoutParams(0,-2,1));bar.addView(Ui.button(this,"↻",()->web.reload()));root.addView(bar);
        progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);root.addView(progress,new LinearLayout.LayoutParams(-1,Ui.dp(this,2)));
        error=Ui.column(this);Ui.pad(error,20,24);error.addView(Ui.text(this,"Нет соединения с Udana",19,Ui.TEXT));error.addView(Ui.button(this,"Повторить",()->{error.setVisibility(View.GONE);web.setVisibility(View.VISIBLE);web.reload();}));error.setVisibility(View.GONE);root.addView(error);
        web=new WebView(this);root.addView(web,new LinearLayout.LayoutParams(-1,0,1));WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);settings.setAllowFileAccess(false);settings.setAllowContentAccess(true);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);settings.setSafeBrowsingEnabled(true);settings.setSupportMultipleWindows(false);
        CookieManager cookies=CookieManager.getInstance();cookies.setAcceptCookie(true);cookies.setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){String raw=request.getUrl().toString(),internal=UrlPolicy.internal(raw);if(internal!=null){if(!internal.equals(raw)){v.loadUrl(internal);return true;}return false;}if(request.isForMainFrame()&&request.hasGesture()&&UrlPolicy.external(raw))try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(raw)));}catch(Exception e){Ui.toast(WebActivity.this,"Не найдено приложение для этой ссылки.");}return true;}
            @Override public void onReceivedSslError(WebView v,SslErrorHandler handler,SslError e){handler.cancel();showError();}
            @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){if(r.isForMainFrame())showError();}
            @Override public void onPageFinished(WebView v,String url){CookieManager.getInstance().flush();}
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onProgressChanged(WebView view,int value){progress.setProgress(value);progress.setVisibility(value==100?View.GONE:View.VISIBLE);}
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){if(picker!=null)picker.onReceiveValue(null);picker=callback;Intent choose=new Intent(Intent.ACTION_OPEN_DOCUMENT);choose.addCategory(Intent.CATEGORY_OPENABLE);choose.setType("*/*");choose.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);String[] types=Arrays.stream(params.getAcceptTypes()).filter(s->s!=null&&!s.isEmpty()).toArray(String[]::new);if(types.length>0)choose.putExtra(Intent.EXTRA_MIME_TYPES,types);try{startActivityForResult(choose,20);return true;}catch(Exception e){picker=null;return false;}}
        });
        web.setDownloadListener((url,userAgent,disposition,mime,length)->{String internal=UrlPolicy.internal(url);if(internal==null){Ui.toast(this,"Для этой загрузки открой ссылку в браузере.");return;}try{String filename=URLUtil.guessFileName(internal,disposition,mime).replaceAll("[\\\\/:*?\"<>|]","_");if(filename.equals(".")||filename.equals(".."))filename="udana-file";DownloadManager.Request request=new DownloadManager.Request(Uri.parse(internal));request.addRequestHeader("Cookie",CookieManager.getInstance().getCookie(UrlPolicy.ORIGIN));request.setTitle(filename);request.setMimeType(mime);request.setDestinationInExternalFilesDir(this,Environment.DIRECTORY_DOWNLOADS,filename);request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);((DownloadManager)getSystemService(DOWNLOAD_SERVICE)).enqueue(request);Ui.toast(this,"Загружаем файл…");}catch(Exception e){Ui.toast(this,"Не удалось начать загрузку.");}});
        cookies.setCookie(UrlPolicy.ORIGIN,store.cookie()+"; Path=/; Secure; HttpOnly; SameSite=Strict",ok->web.loadUrl(target));
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,this::back);
    }
    private void showError(){error.setVisibility(View.VISIBLE);web.setVisibility(View.GONE);progress.setVisibility(View.GONE);}
    @Override public void onWindowFocusChanged(boolean focus){super.onWindowFocusChanged(focus);if(focus)Ui.darkBars(this);}
    private void back(){if(web.canGoBack())web.goBack();else finish();}
    // Android 33+ uses the registered OnBackInvokedCallback; this override is for 26–32.
    @android.annotation.SuppressLint("GestureBackNavigation") @Override public void onBackPressed(){back();}
    @Override protected void onStop(){super.onStop();if(web!=null){CookieManager.getInstance().flush();String cookies=CookieManager.getInstance().getCookie(UrlPolicy.ORIGIN),pair="";if(cookies!=null)for(String item:cookies.split(";"))if(item.trim().startsWith("work_session="))pair=item.trim();if(!pair.equals(store.cookie())){store.cookie(pair);store.bind("");}}}
    @Override protected void onActivityResult(int request,int result,Intent intent){super.onActivityResult(request,result,intent);if(request==20&&picker!=null){List<Uri> uris=new ArrayList<>();if(result==RESULT_OK&&intent!=null){if(intent.getClipData()!=null)for(int i=0;i<intent.getClipData().getItemCount();i++)uris.add(intent.getClipData().getItemAt(i).getUri());else if(intent.getData()!=null)uris.add(intent.getData());}uris.removeIf(u->!"content".equals(u.getScheme()));picker.onReceiveValue(uris.isEmpty()?null:uris.toArray(new Uri[0]));picker=null;}}
    @Override protected void onDestroy(){if(picker!=null)picker.onReceiveValue(null);if(web!=null){web.stopLoading();web.destroy();}super.onDestroy();}
}
