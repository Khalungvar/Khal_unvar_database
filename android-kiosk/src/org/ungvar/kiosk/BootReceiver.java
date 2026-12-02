package org.ungvar.kiosk;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** בהדלקת הטאבלט (ואחרי עדכון של האפליקציה): פותחים את המסוף לבד */
public class BootReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context c, Intent i) {
    Intent m = new Intent(c, MainActivity.class);
    m.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    try { c.startActivity(m); } catch (Exception e) { /* ignore */ }
  }
}
