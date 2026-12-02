package org.ungvar.kiosk;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.app.KeyguardManager;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.UserManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/**
 * 🔐 מסוף אונגוואר — מסוף הגבאים בתוך אפליקציה נעולה.
 * נעילה: אוטומטית (מנהל המכשיר). אין פס עליון, אין בית, אין אפליקציות אחרות.
 * תפריט: לחיצה ארוכה על "חזור" (או על הפינה השמאלית העליונה) → בהירות · WiFi · יציאה (עם הקוד של הטאבלט).
 * חזרה: פותחים את האייקון "מסוף אונגוואר" — ננעל שוב לבד.
 */
public class MainActivity extends Activity {
  static final String HOME = "https://ungvar.org/login/?go=terminal&c=%D7%90%D7%95%D7%A8%20%D7%94%D7%AA%D7%95%D7%A8%D7%94%20%D7%AA%D7%A9%D7%A4%22%D7%96";
  static final int REQ_EXIT = 7;
  static final long LONG_BACK_MS = 1500;

  WebView web;
  DevicePolicyManager dpm;
  ComponentName admin;
  final Handler h = new Handler(Looper.getMainLooper());
  boolean exited = false;       // היציאה אושרה בקוד — לא לנעול עד שחוזרים לאפליקציה
  long backDownAt = 0;
  boolean menuOpen = false;

  @Override
  protected void onCreate(Bundle b) {
    super.onCreate(b);
    dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
    admin = new ComponentName(this, KioskAdmin.class);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

    FrameLayout root = new FrameLayout(this);
    root.setFitsSystemWindows(true); // אנדרואיד 15+: התוכן לא מתחת לפסים של המערכת
    web = new WebView(this);
    root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

    // פינה נסתרת (שמאל למעלה): לחיצה ארוכה של 2 שניות → התפריט (גיבוי, אם "חזור" לא מגיע)
    View corner = new View(this);
    corner.setBackgroundColor(Color.TRANSPARENT);
    corner.setOnTouchListener(new View.OnTouchListener() {
      long down = 0;
      @Override public boolean onTouch(View v, MotionEvent e) {
        if (e.getAction() == MotionEvent.ACTION_DOWN) { down = SystemClock.uptimeMillis(); h.postDelayed(cornerHold, 2000); return true; }
        if (e.getAction() == MotionEvent.ACTION_UP || e.getAction() == MotionEvent.ACTION_CANCEL) { h.removeCallbacks(cornerHold); return true; }
        return true;
      }
    });
    int px = (int) (40 * getResources().getDisplayMetrics().density);
    root.addView(corner, new FrameLayout.LayoutParams(px, px, Gravity.TOP | Gravity.LEFT));
    setContentView(root);

    setupWeb();
    if (b == null) web.loadUrl(HOME); else web.restoreState(b);
  }

  final Runnable cornerHold = new Runnable() { @Override public void run() { openMenu(); } };

  void setupWeb() {
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setTextZoom(100);
    s.setSupportMultipleWindows(false);
    s.setJavaScriptCanOpenWindowsAutomatically(false);
    CookieManager.getInstance().setAcceptCookie(true);
    web.setWebChromeClient(new WebChromeClient()); // confirm() / alert() של המסוף
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        String host = u.getHost() == null ? "" : u.getHost();
        return !(host.equals("ungvar.org") || host.endsWith(".ungvar.org")); // רק האתר שלנו
      }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
        if (r.isForMainFrame()) h.postDelayed(new Runnable() { @Override public void run() { web.reload(); } }, 10000);
      }
      @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
        recreate(); return true;
      }
    });
  }

  @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }

  @Override
  protected void onResume() {
    super.onResume();
    hideBars();
    allowOnly();          // אם נפתחו הגדרות (WiFi) — סוגרים אותן
    if (!exited) lock();
  }

  @Override
  protected void onStop() {
    super.onStop();
    if (exited) exited = false; // יצאו מהאפליקציה → בפעם הבאה שפותחים אותה היא ננעלת שוב
  }

  @Override
  public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) hideBars(); }

  void hideBars() {
    if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController() != null) {
      getWindow().getInsetsController().hide(android.view.WindowInsets.Type.statusBars());
      getWindow().getInsetsController().setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    } else {
      getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
  }

  boolean owner() { return dpm != null && dpm.isDeviceOwnerApp(getPackageName()); }

  void setAllowed(String... extra) {
    if (!owner()) return;
    List<String> l = new ArrayList<>();
    l.add(getPackageName());
    for (String x : extra) if (x != null && !l.contains(x)) l.add(x);
    try { dpm.setLockTaskPackages(admin, l.toArray(new String[0])); } catch (Exception e) { /* ignore */ }
  }

  void allowOnly() { h.removeCallbacks(closeExtra); setAllowed(); }

  final Runnable closeExtra = new Runnable() { @Override public void run() { allowOnly(); bringFront(); } };

  void bringFront() {
    Intent i = new Intent(this, MainActivity.class);
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
    try { startActivity(i); } catch (Exception e) { /* ignore */ }
  }

  void lock() {
    if (owner()) {
      setAllowed();
      try {
        dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS); // תפריט הכיבוי נשאר
        dpm.addUserRestriction(admin, UserManager.DISALLOW_SAFE_BOOT);
        dpm.addUserRestriction(admin, UserManager.DISALLOW_FACTORY_RESET);
      } catch (Exception e) { /* ignore */ }
    }
    ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
    if (am.getLockTaskModeState() == ActivityManager.LOCK_TASK_MODE_NONE) {
      try { startLockTask(); } catch (Exception e) { /* ignore */ }
    }
  }

  // ---------- "חזור": קצר = אחורה בדף; ארוך (1.5 שניות) = התפריט ----------
  @Override
  public boolean onKeyDown(int code, KeyEvent e) {
    if (code == KeyEvent.KEYCODE_BACK) {
      if (e.getRepeatCount() == 0) backDownAt = SystemClock.uptimeMillis();
      e.startTracking();
      if ((e.getFlags() & KeyEvent.FLAG_LONG_PRESS) != 0 || SystemClock.uptimeMillis() - backDownAt >= LONG_BACK_MS) {
        if (!menuOpen) openMenu();
      }
      return true;
    }
    return super.onKeyDown(code, e);
  }

  @Override
  public boolean onKeyLongPress(int code, KeyEvent e) {
    if (code == KeyEvent.KEYCODE_BACK) { if (!menuOpen) openMenu(); return true; }
    return super.onKeyLongPress(code, e);
  }

  @Override
  public boolean onKeyUp(int code, KeyEvent e) {
    if (code == KeyEvent.KEYCODE_BACK) {
      long held = SystemClock.uptimeMillis() - backDownAt;
      if (held >= LONG_BACK_MS) { if (!menuOpen) openMenu(); }
      else if (!e.isCanceled() && !menuOpen && web.canGoBack()) web.goBack();
      return true;
    }
    return super.onKeyUp(code, e);
  }

  @Override public void onBackPressed() { /* מטופל למעלה */ }

  // ---------- התפריט: בהירות · WiFi · יציאה ----------
  void openMenu() {
    if (menuOpen) return;
    menuOpen = true;
    float d = getResources().getDisplayMetrics().density;
    LinearLayout box = new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
    int p = (int) (20 * d);
    box.setPadding(p, p, p, p);

    TextView lb = new TextView(this);
    lb.setText("☀ בהירות");
    lb.setTextSize(18);
    box.addView(lb);
    SeekBar sb = new SeekBar(this);
    sb.setMax(255);
    int cur = 160;
    try { cur = Settings.System.getInt(getContentResolver(), Settings.System.SCREEN_BRIGHTNESS); } catch (Exception e) { /* */ }
    sb.setProgress(cur);
    sb.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
      @Override public void onProgressChanged(SeekBar s, int v, boolean u) { setBrightness(Math.max(10, v)); }
      @Override public void onStartTrackingTouch(SeekBar s) { }
      @Override public void onStopTrackingTouch(SeekBar s) { }
    });
    box.addView(sb, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (int) (56 * d)));

    Button wifi = new Button(this);
    wifi.setText("📶 WiFi");
    wifi.setTextSize(18);
    box.addView(wifi);
    Button reload = new Button(this);
    reload.setText("⟳ טעינה מחדש של המסוף");
    reload.setTextSize(18);
    box.addView(reload);
    Button exit = new Button(this);
    exit.setText("🔓 יציאה מהמסוף (קוד הטאבלט)");
    exit.setTextSize(18);
    box.addView(exit);

    final AlertDialog dlg = new AlertDialog.Builder(this).setView(box).setNegativeButton("סגירה", null).create();
    dlg.setOnDismissListener(new android.content.DialogInterface.OnDismissListener() { @Override public void onDismiss(android.content.DialogInterface di) { menuOpen = false; hideBars(); } });
    wifi.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { dlg.dismiss(); openWifi(); } });
    reload.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { dlg.dismiss(); web.loadUrl(HOME); } });
    exit.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { dlg.dismiss(); askExit(); } });
    dlg.show();
  }

  void setBrightness(int v) {
    WindowManager.LayoutParams lp = getWindow().getAttributes();
    lp.screenBrightness = v / 255f;
    getWindow().setAttributes(lp);
    if (owner()) {
      try {
        dpm.setSystemSetting(admin, Settings.System.SCREEN_BRIGHTNESS_MODE, "0");
        dpm.setSystemSetting(admin, Settings.System.SCREEN_BRIGHTNESS, String.valueOf(v));
      } catch (Exception e) { /* ignore */ }
    }
  }

  /** חלון ה-WiFi של המערכת — מותר לדקה וחצי, ואז נסגר לבד וחוזרים למסוף */
  void openWifi() {
    Intent i = Build.VERSION.SDK_INT >= 29 ? new Intent(Settings.Panel.ACTION_WIFI) : new Intent(Settings.ACTION_WIFI_SETTINGS);
    String pkg = pkgOf(i);
    setAllowed(pkg);
    h.removeCallbacks(closeExtra);
    h.postDelayed(closeExtra, 90000);
    try { startActivity(i); } catch (Exception e) { allowOnly(); }
  }

  String pkgOf(Intent i) {
    ResolveInfo r = getPackageManager().resolveActivity(i, 0);
    return r != null && r.activityInfo != null ? r.activityInfo.packageName : "com.android.settings";
  }

  void askExit() {
    KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
    Intent i = km != null && km.isDeviceSecure() ? km.createConfirmDeviceCredentialIntent("יציאה מהמסוף", "הקוד של הטאבלט") : null;
    if (i == null) {
      new AlertDialog.Builder(this).setMessage("לצאת מהמסוף?")
          .setPositiveButton("יציאה", new android.content.DialogInterface.OnClickListener() { @Override public void onClick(android.content.DialogInterface di, int w) { doExit(); } })
          .setNegativeButton("ביטול", null).show();
      return;
    }
    setAllowed(pkgOf(i));
    h.removeCallbacks(closeExtra);
    h.postDelayed(closeExtra, 90000);
    try { startActivityForResult(i, REQ_EXIT); } catch (Exception e) { allowOnly(); }
  }

  @Override
  protected void onActivityResult(int req, int res, Intent data) {
    super.onActivityResult(req, res, data);
    if (req == REQ_EXIT) {
      allowOnly();
      if (res == RESULT_OK) doExit();
    }
  }

  void doExit() {
    exited = true;
    try { stopLockTask(); } catch (Exception e) { /* ignore */ }
    Intent home = new Intent(Intent.ACTION_MAIN);
    home.addCategory(Intent.CATEGORY_HOME);
    home.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    try { startActivity(home); } catch (Exception e) { /* ignore */ }
  }
}
