package team.udana.android;

import android.app.*;
import android.content.*;
import android.content.res.ColorStateList;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.*;
import android.widget.*;
import android.text.InputType;

final class Ui {
    static void darkBars(Activity a){if(android.os.Build.VERSION.SDK_INT>=30){WindowInsetsController c=a.getWindow().getInsetsController();if(c!=null)c.setSystemBarsAppearance(0,WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);}else a.getWindow().getDecorView().setSystemUiVisibility(0);}
    static final int BG=Color.rgb(24,25,27),CARD=Color.rgb(35,36,39),LINE=Color.rgb(57,58,62),TEXT=Color.rgb(243,243,245),MUTED=Color.rgb(161,163,170),ACCENT=Color.rgb(255,107,74),BLUE=Color.rgb(105,145,231);
    static int dp(Context c,float n){return Math.round(n*c.getResources().getDisplayMetrics().density);}
    static LinearLayout column(Context c){LinearLayout v=new LinearLayout(c);v.setOrientation(LinearLayout.VERTICAL);return v;}
    static LinearLayout row(Context c){LinearLayout v=new LinearLayout(c);v.setGravity(Gravity.CENTER_VERTICAL);return v;}
    static TextView text(Context c,String s,int size,int color){TextView t=new TextView(c);t.setText(s);t.setTextSize(size);t.setTextColor(color);t.setFontFeatureSettings("kern");return t;}
    static TextView title(Context c,String s,int size){TextView t=text(c,s,size,TEXT);t.setTypeface(null,Typeface.BOLD);t.setGravity(Gravity.CENTER_VERTICAL);return t;}
    static void pad(View v,int x,int y){v.setPadding(dp(v.getContext(),x),dp(v.getContext(),y),dp(v.getContext(),x),dp(v.getContext(),y));}
    static GradientDrawable background(int color,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(radius);return d;}
    static Button button(Context c,String text,Runnable action){Button b=new Button(c);b.setText(text);b.setAllCaps(false);b.setTextColor(TEXT);b.setTextSize(14);b.setMinHeight(dp(c,48));b.setElevation(0);b.setStateListAnimator(null);b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x22FFFFFF),background(CARD,dp(c,12)),null));pad(b,12,4);b.setOnClickListener(v->action.run());return b;}
    static Button primary(Context c,String text,Runnable action){Button b=button(c,text,action);b.setBackground(background(ACCENT,dp(c,12)));b.setTextColor(BG);return b;}
    static EditText input(Context c,String hint,boolean multi){EditText e=new EditText(c);e.setHint(hint);e.setTextColor(TEXT);e.setHintTextColor(MUTED);e.setTextSize(16);e.setSingleLine(!multi);e.setInputType(InputType.TYPE_CLASS_TEXT|(multi?InputType.TYPE_TEXT_FLAG_MULTI_LINE:InputType.TYPE_TEXT_FLAG_CAP_SENTENCES));e.setMinHeight(dp(c,52));pad(e,12,10);e.setBackground(background(CARD,dp(c,10)));return e;}
    static void gap(LinearLayout p,int n){View v=new View(p.getContext());p.addView(v,new LinearLayout.LayoutParams(1,dp(p.getContext(),n)));}
    static void line(LinearLayout p){View v=new View(p.getContext());v.setBackgroundColor(LINE);p.addView(v,new LinearLayout.LayoutParams(-1,dp(p.getContext(),1)));}
    static ScrollView scroll(Context c,View child){ScrollView s=new ScrollView(c);s.setFillViewport(true);s.addView(child);return s;}
    static void toast(Context c,String text){Toast.makeText(c,text,Toast.LENGTH_LONG).show();}
    static void error(Activity a,String text){new AlertDialog.Builder(a).setTitle("Udana").setMessage(text).setPositiveButton("Понятно",null).show();}
    static TextView heading(LinearLayout p,String s){TextView t=title(p.getContext(),s,18);pad(t,16,14);p.addView(t);return t;}
    static class Icon extends View {
        final String kind;int color=TEXT;final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);final Path q=new Path();
        Icon(Context c,String kind,int color){super(c);this.kind=kind;this.color=color;setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);}
        @Override protected void onDraw(Canvas c){super.onDraw(c);float size=Math.min(getWidth(),getHeight()),x=(getWidth()-size)/2,y=(getHeight()-size)/2;c.save();c.translate(x,y);c.scale(size/24,size/24);p.setColor(color);p.setStrokeWidth(1.7f);p.setStrokeCap(Paint.Cap.ROUND);p.setStrokeJoin(Paint.Join.ROUND);p.setStyle(Paint.Style.STROKE);
            q.reset();
            switch(kind){
                case "brand":p.setStyle(Paint.Style.FILL);c.drawRoundRect(3,4,7,15,2,2,p);c.drawRoundRect(10,9,14,20,2,2,p);c.drawRoundRect(17,4,21,15,2,2,p);break;
                case "home":q.moveTo(3,10);q.lineTo(12,3);q.lineTo(21,10);q.moveTo(5,9);q.lineTo(5,21);q.lineTo(19,21);q.lineTo(19,9);c.drawPath(q,p);break;
                case "tasks":c.drawCircle(12,12,9,p);q.moveTo(7,12);q.lineTo(10,15);q.lineTo(17,8);c.drawPath(q,p);break;
                case "projects":c.drawRoundRect(3,5,21,21,3,3,p);c.drawLine(8,3,8,7,p);c.drawLine(16,3,16,7,p);c.drawLine(7,11,17,11,p);c.drawLine(7,15,14,15,p);break;
                case "inbox":q.moveTo(4,4);q.lineTo(20,4);q.lineTo(22,18);q.lineTo(16,18);q.lineTo(14,21);q.lineTo(10,21);q.lineTo(8,18);q.lineTo(2,18);q.close();c.drawPath(q,p);break;
                case "search":c.drawCircle(10,10,6,p);c.drawLine(15,15,21,21,p);break;
                case "plus":c.drawLine(12,4,12,20,p);c.drawLine(4,12,20,12,p);break;
                case "back":q.moveTo(14,4);q.lineTo(6,12);q.lineTo(14,20);c.drawPath(q,p);break;
            }c.restore();
        }
    }
}
