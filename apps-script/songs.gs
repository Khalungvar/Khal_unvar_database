/**
 * 🎵 ungvar.org/songs — שמירה של סדר הניגונים מהדף הציבורי (עם קוד עריכה).
 *
 * פרויקט Apps Script נפרד, נפרס כ-Web app: Execute as: Me · Who has access: Anyone.
 * הקוד לעריכה נשמר ב-Script Properties בשם EDIT_CODE (לא בקוד הזה — המאגר ציבורי).
 *
 * GET  ?action=events            → רשימת האירועים (מזהה + שם) מלשונית SbEvents
 * POST {action:'check', code}    → {ok:true} אם הקוד נכון
 * POST {action:'save', code, rows:[...]} → שומר את כל לשונית Songs (בגיליון התצוגה)
 * POST {action:'upload', code, name, mime, data(base64)} → קובץ שמע לדרייב, פתוח לכל מי שיש לו קישור → {id}
 */
var DISPLAY_SHEET_ID = '1hhrsXNhDCK7OGXOClTPE8pxOJ3EjmTmndH0r_qrms70';
var MAIN_SHEET_ID = '16gyhQ4W7p2DHjPMtdXldFynG1KUzDypGvTvYlS7cnJY';
var TAB = 'Songs';
var HEAD = ['song_id', 'event_id', 'event_title', 'ord', 'kind', 'title', 'yt', 'file_id', 'note', 'updated_at', 'by', 'prio', 'learn', 'rec', 'nowords'];
var FOLDER = 'ungvar.org – ניגונים';

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function okCode_(code) {
  var want = PropertiesService.getScriptProperties().getProperty('EDIT_CODE') || '';
  if (!want) return false;
  var ok = String(code || '').trim() === String(want).trim();
  if (!ok) Utilities.sleep(1200);
  return ok;
}

function doGet(e) {
  var a = (e && e.parameter && e.parameter.action) || '';
  if (a === 'events') {
    var sh = SpreadsheetApp.openById(MAIN_SHEET_ID).getSheetByName('SbEvents');
    var v = sh.getDataRange().getDisplayValues();
    var h = v[0];
    var ix = function (k) { return h.indexOf(k); };
    var list = v.slice(1).filter(function (r) { return r[ix('event_id')]; }).map(function (r) {
      var day = r[ix('day_label')] || '', heb = r[ix('heb_date')] || '', ti = r[ix('title')] || '';
      return { id: String(r[ix('event_id')]), ord: Number(r[ix('ord')]) || 99, date: r[ix('date')] || '', name: day + (heb ? ' ' + heb : '') + ' · ' + ti };
    }).sort(function (x, y) { return x.ord - y.ord || String(x.date).localeCompare(String(y.date)); });
    return out_({ ok: true, events: list });
  }
  return out_({ ok: true });
}

function doPost(e) {
  var b = {};
  try { b = JSON.parse(e.postData.contents || '{}'); } catch (x) { return out_({ ok: false, error: 'bad' }); }
  if (!okCode_(b.code)) return out_({ ok: false, error: 'code' });
  if (b.action === 'check') return out_({ ok: true });
  if (b.action === 'save') {
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var ss = SpreadsheetApp.openById(DISPLAY_SHEET_ID);
      var sh = ss.getSheetByName(TAB) || ss.insertSheet(TAB);
      var rows = (b.rows || []).map(function (o) { return HEAD.map(function (k) { return o[k] == null ? '' : String(o[k]); }); });
      sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), HEAD.length).clearContent();
      sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);
      if (rows.length) {
        sh.getRange(2, 1, rows.length, HEAD.length).setNumberFormat('@').setValues(rows);
      }
      SpreadsheetApp.flush();
    } finally { lock.releaseLock(); }
    return out_({ ok: true, n: (b.rows || []).length });
  }
  if (b.action === 'upload') {
    var it = DriveApp.getFoldersByName(FOLDER);
    var folder = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER);
    var blob = Utilities.newBlob(Utilities.base64Decode(b.data || ''), b.mime || 'audio/mpeg', String(b.name || 'audio').slice(0, 120));
    var f = folder.createFile(blob);
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return out_({ ok: true, id: f.getId() });
  }
  return out_({ ok: false, error: 'action' });
}

/** מפעילים פעם אחת מהעורך כדי לאשר הרשאות (גיליונות + דרייב). */
function authorize() {
  SpreadsheetApp.openById(DISPLAY_SHEET_ID).getName();
  SpreadsheetApp.openById(MAIN_SHEET_ID).getName();
  DriveApp.getRootFolder().getName();
}
