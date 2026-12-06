// 💳 מסוף הגבאי — מסך מלא בלי גלילה (טאבלט לרוחב / מחשב), לקמפיין אחד.
//   שורה עליונה: שם הקמפיין · סכומים בקטן · מצב החיבור.  מתחתיה: 5 לשוניות.
//   ➕ תרומה חדשה · 🧾 קבלות ותיקונים · 🤝 הבטחות · ⏳ מי עוד לא תרם · 👤 איש קשר חדש
//   בלי אינטרנט: התרומה נשמרת בטאבלט (localStorage) ועולה לבד כשהחיבור חוזר.
//   פתיחה: מתוך מסוף הקמפיין, או ישר בקישור ungvar.org/login/?go=terminal&c=<שם הקמפיין> (מצב טאבלט — בלי יציאה לאתר).
//   הצגה על המסך — תגיות ב-event_note: [anon] אנונימי · [hide] לא להציג · [show:שם] שם אחר (המסך עצמו ייבנה בהמשך).
import { state, saveDonation, deleteDonation, saveContact, loadAll, saveOccasion } from './data.js';
import { dirtyTabs } from './google.js';
import { escapeHtml as h, isTrue } from './util.js';
import { todayIso, toHebrew, formatHebrew, yearFromLabel, hebrewNumber, monthHe, yearLabel } from './hebdate.js';
import { money } from './donations.js';
import { campaignOrg } from './scope.js';
import { settingsOf, loadSettings, invitesOf, addInvite } from './campx.js';
import { CONFIG } from './config.js';
import { currentToken, tokenLeft, requestToken, deviceMode, setDevice } from './google.js';
import { allCampaigns } from './campaigns.js';
import { getLang } from './i18n.js';

const $ = (s, r = document) => r.querySelector(s);
// ---------- שפה: עב · יי · EN (נשמר בטאבלט; בקישור: &l=he|yi|en) ----------
const T = {
  he: { new: 'תרומה חדשה', list: 'קבלות ותיקונים', pledges: 'הבטחות', notyet: 'מי עוד לא תרם', contact: 'איש קשר חדש',
    cash: 'מזומן', checks: "צ'קים", card: 'אשראי', openPl: 'הבטחות פתוחות', online: '🟢 מחובר', offline: '🔴 אין חיבור', waiting: 'ממתינות', close: '✕ סגירה', reload: 'רענון', rlDone: '⟳ עודכן', pair: '🔐 חיבור קבוע', paired: '🔐 הטאבלט מחובר קבוע — בלי כניסה לגוגל', pairQ: 'לחבר את הטאבלט הזה קבוע? אחרי זה הוא לא יצטרך כניסה לגוגל ולא יפוג אחרי שעה. אפשר לנתק אותו מהמחשב: ניהול › גישה לשיט › טאבלטים.',
    instT: 'תשלומים', instOne: 'תשלום אחד', instN: 'תשלומים', instNow: 'עכשיו', instMonthly: 'כל חודש', instOk: '💳 הוראת קבע לשאר התשלומים נוצרה',
    instErr: '⚠ התשלום הראשון נגבה, אבל הוראת הקבע לא נוצרה — שאר התשלומים נשארו כהבטחות', stopInst: '⏹ לעצור תשלומים',
    stopQ: 'לעצור את התשלומים הבאים בכרטיס? (מה שכבר נגבה נשאר)', stopped: '⏹ התשלומים נעצרו', 'e_bad-inst': 'מספר תשלומים לא תקין',
    who: '1 · מי התורם?', amount: '2 · סכום', orTier: ' / זכות', pay: '3 · תשלום', search: '🔍 שם או טלפון', typeName: 'מקלידים שם או טלפון…', notFound: 'לא נמצא',
    lastYear: 'שנה שעברה', notGiven: 'לא תרם', thisYear: 'השנה', notYetGiven: 'עוד לא תרם', sameAs: 'כמו בפעם הקודמת', other: '✕ תורם אחר',
    nameOnly: 'שם בלבד', nameOnlyNote: 'שם בלבד — לא באנשי הקשר', newContact: '👤 איש קשר חדש', checkNo: "מספר צ'ק", note: '📝 הערה (לא חובה)', onScreen: '📺 על המסך',
    dispName: 'השם שיוצג על המסך', record: 'לרשום', recording: 'רושם…', recorded: 'נרשם', savedOffline: '💾 נשמר בטאבלט (אין חיבור) — יעלה לבד', allUp: '✅ כל התרומות שנשמרו בטאבלט עלו',
    searchDon: '🔍 חיפוש בתרומות', donations: 'תרומות', pending: '⏳ ממתין לחיבור', receipt: '📧 קבלה', fix: '✏ תיקון', noDon: 'אין עדיין תרומות',
    searchPl: '🔍 חיפוש בהבטחות', openPledges: 'הבטחות פתוחות', paid: '✓ שולם', noPl: 'אין הבטחות פתוחות 🎉', pledge: 'הבטחה',
    searchAny: '🔍 חיפוש', notYetN: 'עוד לא תרמו', firstPrev: 'קודם מי שתרם ב', inList: '✉ ברשימת התפוצה', give: '➕ לרשום תרומה', allGave: 'כולם כבר תרמו 🎉 (או שרשימת התפוצה ריקה)',
    fTitleHe: 'תואר (עברית)', fFirstHe: 'שם פרטי (עברית)', fLastHe: 'שם משפחה (עברית)', fTitleEn: 'תואר (אנגלית)', fFirstEn: 'שם פרטי (אנגלית)', fLastEn: 'שם משפחה (אנגלית)',
    dupQ: 'כבר יש במאגר איש קשר עם אותו טלפון / אימייל / שם:', dupUse: 'OK = לבחור אותו (לא להוסיף כפול) · ביטול = להוסיף בכל זאת',
    fPhone: 'טלפון', fEmail: 'אימייל', fAddr: 'כתובת', fCity: 'עיר', fState: 'מדינה', fZip: 'מיקוד', saveGo: '✓ לשמור ולעבור לתרומה', saving: 'שומר…', needName: 'צריך שם פרטי ושם משפחה', contactSaved: '👤 איש הקשר נשמר', editC: '✏ עריכה', contactUpd: '✏ הפרטים עודכנו', fWife: 'שם האישה', editCT: '✏ עריכת פרטים',
    editT: '✏ תיקון תרומה', amountUsd: 'סכום ($)', method: 'אופן תשלום', shownName: 'שם שיוצג (אם "שם אחר")', histNote: 'כל שינוי נשמר בהיסטוריה. אם כבר יצאה קבלה ושינית סכום — שלחו קבלה מחדש (📧).',
    cancelDon: '🗑 ביטול התרומה', closeB: 'סגירה', save: '✓ שמירה', saved: '✓ נשמר', cancelQ: 'לבטל את התרומה של', canceled: '🗑 בוטל',
    payT: '✓ תשלום על הבטחה', checkIf: "מספר צ'ק (אם צ'ק)", paidOk: '✓ שולם',
    rcT: '📧 קבלה במייל', noRcPledge: 'על הבטחה שעוד לא שולמה אין קבלה — קודם "✓ שולם"', hasRc: 'כבר יש קבלה מס\'', otherAmt: 'בסכום אחר: היא תבוטל ותצא קבלה חדשה', resend: 'היא תישלח שוב',
    toEmail: 'לאיזה אימייל?', send: '📧 לשלוח', sending: 'שולח…', rcSent: 'נשלחה ל-', rcWord: 'קבלה',
    ded: 'הקדשה', dedText: 'נוסח', yzName: 'שם הנפטר', benBat: 'בן / בת', yzFather: 'שם האב', yzRel: 'קרבה (ליארצייט בכרטיס)', yzDate: 'תאריך יארצייט (עברי)', noYear: 'בלי שנה', orType: 'או להקליד', yzSaved: 'עם תאריך — נשמר גם כיארצייט בכרטיס של התורם', ok: 'אישור', save: 'שמירה', needName: 'חסר שם הנפטר', badDate: 'צריך יום וחודש (או לא כלום)', fromTerm: 'ממסוף הגבאי', yzFail: 'היארצייט לא נשמר', yzAdded: 'נוסף יארצייט בכרטיס', dedSaved: 'ההקדשה נשמרה', dedBtn: '🕯 הקדשה',
    renew: '🔑 לחדש כניסה', renewed: '🔑 הכניסה חודשה',
    byAddr: 'לפי הכתובת', fundNo: 'מספר שובר / כרטיס', otherFund: 'אחר', scan: '📷 ברקוד', chkPhoto: '📷 צילום', reading: 'קורא…', readOk: '📷 מולא מהתמונה — נא לבדוק', readFail: '📷 לא הצלחתי לקרוא — נא למלא ידנית',
    s_amt: 'סכום', s_name: 'א-ב', s_date: 'תאריך', zech: 'זכויות', lastGave: 'תרם לאחרונה', notInYears: 'לא תרם ב',
    cardT: '💳 חיוב כרטיס', cardNo: 'מספר כרטיס', exp: 'תוקף (MM/YY)', zip: 'מיקוד (לא חובה)', charge: '💳 לחייב', charging: 'מחייב…', cardOk: '✅ חויב',
    otherDev: 'נסלק כבר במכשיר אחר? רק לרשום', last4: '4 ספרות אחרונות', justRec: '✓ רק לרשום', cardLoading: 'טוען את שדות הכרטיס…',
    e_declined: 'הכרטיס נדחה', 'e_need-card': 'חסר מספר כרטיס או CVV', 'e_bad-exp': 'תוקף לא תקין (MM/YY)', 'e_bad-amount': 'סכום לא תקין', 'e_not-ready': 'הסליקה עוד לא מוגדרת בשרת',
    'e_not-allowed': 'אין הרשאה לחייב', e_offline: 'אין חיבור — אי אפשר לחייב כרטיס עכשיו', e_busy: 'החיוב כבר בתהליך — חכו רגע', e_gateway: 'תקלה בחיבור לסליקה',
    rcAsk: '📧 קבלה', rcTo: 'לשלוח קבלה לאימייל הזה?', rcYes: '✓ נכון — לשלוח קבלה', rcNo: 'לא לשלוח קבלה', noEmail: 'אין אימייל — להוסיף אימייל לקבלה:',
    saveSend: '✓ לשמור ולשלוח', sureNo: 'בטוח לא לשלוח קבלה?', badEmail: 'האימייל לא תקין', didYouMean: 'אולי התכוונת ל:', fixIt: 'כן, לתקן', sendAnyway: 'לשלוח בכל זאת',
    emailUpd: '✉ האימייל עודכן אצל', nameOnlyRc: 'שם בלבד: האימייל ישמש רק לקבלה הזו', rcOffline: 'קבלה — אפשר לשלוח מ"קבלות ותיקונים" כשיחזור החיבור',
    d_normal: 'רגיל', d_anon: 'הרוצה בעילום שמו', d_name: 'שם אחר', d_hide: 'לא להציג', nameOnlyBtn: 'שם בלבד' },
  yi: { new: 'נייע נדבה', list: 'קבלות און תיקונים', pledges: 'הבטחות', notyet: 'ווער האט נאך נישט געגעבן', contact: 'נייער קאנטאקט',
    cash: 'קעש', checks: 'טשעקס', card: 'קרעדיט', openPl: 'אפענע הבטחות', online: '🟢 פארבונדן', offline: '🔴 נישט פארבונדן', waiting: 'ווארטן', close: '✕ צומאכן', reload: 'דערפרישן', rlDone: '⟳ דערפרישט', pair: '🔐 שטענדיג פארבינדן', paired: '🔐 דער טאבלעט איז שטענדיג פארבונדן — אן גוגל', pairQ: 'פארבינדן דעם טאבלעט שטענדיג? דערנאך דארף ער נישט אריינלאגן מיט גוגל און עס גייט נישט אויס נאך א שעה. מ\'קען אים אפשניידן פונעם קאמפיוטער: אדמין › צוטריט צום שיט › טאבלעטס.',
    instT: 'צאלונגען', instOne: 'איין צאלונג', instN: 'צאלונגען', instNow: 'יעצט', instMonthly: 'יעדן חודש', instOk: '💳 די הוראת קבע פאר די איבריגע צאלונגען איז געמאכט',
    instErr: '⚠ די ערשטע צאלונג איז דורך, אבער די הוראת קבע איז נישט געמאכט — די איבריגע זענען געבליבן ווי הבטחות', stopInst: '⏹ אפשטעלן צאלונגען',
    stopQ: 'אפשטעלן די קומענדיגע צאלונגען פון קארטל? (וואס איז שוין באצאלט בלייבט)', stopped: '⏹ די צאלונגען זענען אפגעשטעלט', 'e_bad-inst': 'נישט ריכטיגע צאל צאלונגען',
    who: '1 · ווער איז דער נדבן?', amount: '2 · סכום', orTier: ' / זכות', pay: '3 · באצאלן', search: '🔍 נאמען אדער טעלעפאן', typeName: 'שרייבט א נאמען אדער טעלעפאן…', notFound: 'נישט געטראפן',
    lastYear: 'פארעם יאר', notGiven: 'נישט געגעבן', thisYear: 'היי יאר', notYetGiven: 'נאך נישט געגעבן', sameAs: 'ווי לעצטע מאל', other: '✕ אן אנדערער',
    nameOnly: 'נאר א נאמען', nameOnlyNote: 'נאר א נאמען — נישט אין די קאנטאקטן', newContact: '👤 נייער קאנטאקט', checkNo: 'טשעק נומער', note: '📝 באמערקונג (נישט נויטיג)', onScreen: '📺 אויפן סקרין',
    dispName: 'דער נאמען וואס ווערט געוויזן', record: 'פארשרייבן', recording: 'שרייבט…', recorded: 'פארשריבן', savedOffline: '💾 געהאלטן אינעם טאבלעט (נישט פארבונדן) — וועט ארויפגיין אליין', allUp: '✅ אלע נדבות פונעם טאבלעט זענען ארויף',
    searchDon: '🔍 זוכן אין די נדבות', donations: 'נדבות', pending: '⏳ ווארט אויף פארבינדונג', receipt: '📧 קבלה', fix: '✏ פאררעכטן', noDon: 'נאך קיין נדבות',
    searchPl: '🔍 זוכן אין די הבטחות', openPledges: 'אפענע הבטחות', paid: '✓ באצאלט', noPl: 'קיין אפענע הבטחות 🎉', pledge: 'הבטחה',
    searchAny: '🔍 זוכן', notYetN: 'נאך נישט געגעבן', firstPrev: 'פריער די וואס האבן געגעבן אין', inList: '✉ אין דער רשימה', give: '➕ פארשרייבן א נדבה', allGave: 'אלע האבן שוין געגעבן 🎉 (אדער די רשימה איז ליידיג)',
    fTitleHe: 'טיטל (לשון קודש)', fFirstHe: 'ערשטער נאמען (לשון קודש)', fLastHe: 'פאמיליע (לשון קודש)', fTitleEn: 'טיטל (ענגליש)', fFirstEn: 'ערשטער נאמען (ענגליש)', fLastEn: 'פאמיליע (ענגליש)',
    dupQ: 'ס\'איז שוין דא אין רשימה א קאנטאקט מיט די זעלבע טעלעפאן / אימעיל / נאמען:', dupUse: 'OK = אים אויסקלייבן (נישט צולייגן דאפל) · Cancel = פונדעסטוועגן צולייגן',
    fPhone: 'טעלעפאן', fEmail: 'אימעיל', fAddr: 'אדרעס', fCity: 'שטאט', fState: 'סטעיט', fZip: 'זיפ', saveGo: '✓ אפהיטן און גיין צו דער נדבה', saving: 'היט אפ…', needName: 'מ\'דארף א ערשטן נאמען און א פאמיליע', contactSaved: '👤 דער קאנטאקט איז אפגעהיטן', editC: '✏ רעדאקטירן', contactUpd: '✏ די פרטים זענען דערהיינטיגט', fWife: 'ווייב\'ס נאמען', editCT: '✏ רעדאקטירן פרטים',
    editT: '✏ פאררעכטן א נדבה', amountUsd: 'סכום ($)', method: 'ווי באצאלט', shownName: 'נאמען אויפן סקרין (ביי "אן אנדער נאמען")', histNote: 'יעדע ענדערונג ווערט פארשריבן. אויב א קבלה איז שוין ארויס און דער סכום האט זיך געטוישט — שיקט א נייע קבלה (📧).',
    cancelDon: '🗑 בטל\'ן די נדבה', closeB: 'צומאכן', save: '✓ אפהיטן', saved: '✓ אפגעהיטן', cancelQ: 'בטל\'ן די נדבה פון', canceled: '🗑 בטל געמאכט',
    payT: '✓ באצאלט א הבטחה', checkIf: 'טשעק נומער (ביי א טשעק)', paidOk: '✓ באצאלט',
    rcT: '📧 קבלה אין אימעיל', noRcPledge: 'אויף א הבטחה וואס איז נאך נישט באצאלט איז נישטא קיין קבלה — ערשט "✓ באצאלט"', hasRc: 'ס\'איז שוין דא קבלה נומ\'', otherAmt: 'אויף אן אנדער סכום: זי וועט בטל ווערן און א נייע קבלה גייט ארויס', resend: 'זי וועט נאכאמאל געשיקט ווערן',
    toEmail: 'צו וועלכע אימעיל?', send: '📧 שיקן', sending: 'שיקט…', rcSent: 'געשיקט צו', rcWord: 'קבלה',
    ded: 'הקדשה', dedText: 'נוסח', yzName: 'נאמען פונעם נפטר', benBat: 'בן / בת', yzFather: 'נאמען פונעם טאטן', yzRel: 'קרובישאפט (פאר\'ן יארצייט)', yzDate: 'יארצייט דאטום', noYear: 'אן א יאר', orType: 'אדער שרייבן', yzSaved: 'מיט א דאטום — ווערט אויך א יארצייט ביים נדבן', ok: 'גוט', save: 'אפהיטן', needName: 'פעלט דער נאמען פונעם נפטר', badDate: 'מען דארף א טאג און א חודש (אדער גארנישט)', fromTerm: 'פונעם גבאי טערמינאל', yzFail: 'דער יארצייט איז נישט אפגעהיטן', yzAdded: 'צוגעלייגט א יארצייט', dedSaved: 'די הקדשה איז אפגעהיטן', dedBtn: '🕯 הקדשה',
    renew: '🔑 נאכאמאל אריינלאגן', renewed: '🔑 אריינגעלאגט',
    byAddr: 'לויט דער אדרעס', fundNo: 'וואוטשער / קארד נומער', otherFund: 'אנדערע', scan: '📷 בארקאוד', chkPhoto: '📷 בילד', reading: 'לייענט…', readOk: '📷 אויסגעפילט פונעם בילד — ביטע קוקט איבער', readFail: '📷 קען נישט לייענען — ביטע פילט אויס אליין',
    s_amt: 'סכום', s_name: 'א-ב', s_date: 'דאטום', zech: 'זכותים', lastGave: 'לעצטע מאל געגעבן', notInYears: 'נישט געגעבן אין',
    cardT: '💳 קרעדיט קארד', cardNo: 'קארד נומער', exp: 'ביז (MM/YY)', zip: 'זיפ (נישט נויטיג)', charge: '💳 טשארדזשן', charging: 'טשארדזשט…', cardOk: '✅ געטשארדזשט',
    otherDev: 'שוין געטשארדזשט אויף אן אנדער מאשין? נאר פארשרייבן', last4: 'לעצטע 4 ציפערן', justRec: '✓ נאר פארשרייבן', cardLoading: 'לאדט די קארד פעלדער…',
    e_declined: 'די קארד איז אפגעווארפן', 'e_need-card': 'פעלט די קארד נומער אדער CVV', 'e_bad-exp': 'נישט ריכטיג (MM/YY)', 'e_bad-amount': 'נישט ריכטיגער סכום', 'e_not-ready': 'דער טשארדזש איז נאך נישט איינגעשטעלט',
    'e_not-allowed': 'קיין רשות צו טשארדזשן', e_offline: 'נישט פארבונדן — מ\'קען יעצט נישט טשארדזשן', e_busy: 'דער טשארדזש גייט שוין — ווארט א רגע', e_gateway: 'א פראבלעם מיט דער פארבינדונג',
    rcAsk: '📧 קבלה', rcTo: 'שיקן די קבלה צו דעם אימעיל?', rcYes: '✓ ריכטיג — שיקן קבלה', rcNo: 'נישט שיקן קיין קבלה', noEmail: 'קיין אימעיל — צולייגן אן אימעיל פאר דער קבלה:',
    saveSend: '✓ אפהיטן און שיקן', sureNo: 'זיכער נישט שיקן קיין קבלה?', badEmail: 'דער אימעיל איז נישט ריכטיג', didYouMean: 'אפשר האט איר געמיינט:', fixIt: 'יא, פאררעכטן', sendAnyway: 'שיקן סיי ווי',
    emailUpd: '✉ דער אימעיל איז דערהיינטיגט ביי', nameOnlyRc: 'נאר א נאמען: דער אימעיל איז נאר פאר די קבלה', rcOffline: 'קבלה — מ\'קען שיקן פון "קבלות און תיקונים" ווען עס איז פארבונדן',
    d_normal: 'געווענליך', d_anon: 'הרוצה בעילום שמו', d_name: 'אן אנדער נאמען', d_hide: 'נישט ווייזן', nameOnlyBtn: 'נאר א נאמען' },
  en: { new: 'New donation', list: 'Receipts & fixes', pledges: 'Pledges', notyet: "Haven't given yet", contact: 'New contact',
    cash: 'Cash', checks: 'Checks', card: 'Card', openPl: 'Open pledges', online: '🟢 Online', offline: '🔴 Offline', waiting: 'waiting', close: '✕ Close', reload: 'Refresh', rlDone: '⟳ Updated', pair: '🔐 Permanent link', paired: '🔐 This tablet is permanently linked — no Google sign-in', pairQ: 'Link this tablet permanently? It will no longer need a Google sign-in and will not expire after an hour. You can unlink it from the computer: Admin › Sheet access › Tablets.',
    instT: 'Payments', instOne: 'One payment', instN: 'payments', instNow: 'now', instMonthly: 'monthly', instOk: '💳 Monthly payments set up for the rest',
    instErr: '⚠ First payment charged, but the monthly schedule failed — the rest stay as pledges', stopInst: '⏹ Stop payments',
    stopQ: 'Stop the remaining card payments? (what was charged stays)', stopped: '⏹ Payments stopped', 'e_bad-inst': 'Invalid number of payments',
    who: '1 · Who is the donor?', amount: '2 · Amount', orTier: ' / Sponsorship', pay: '3 · Payment', search: '🔍 Name or phone', typeName: 'Type a name or phone…', notFound: 'Not found',
    lastYear: 'Last year', notGiven: 'did not give', thisYear: 'This year', notYetGiven: 'not yet', sameAs: 'Same as last time', other: '✕ Other donor',
    nameOnly: 'Name only', nameOnlyNote: 'Name only — not in contacts', newContact: '👤 New contact', checkNo: 'Check number', note: '📝 Note (optional)', onScreen: '📺 On the screen',
    dispName: 'Name to show on the screen', record: 'Record', recording: 'Saving…', recorded: 'Recorded', savedOffline: '💾 Saved on the tablet (offline) — will upload by itself', allUp: '✅ All donations saved on the tablet were uploaded',
    searchDon: '🔍 Search donations', donations: 'donations', pending: '⏳ Waiting for connection', receipt: '📧 Receipt', fix: '✏ Fix', noDon: 'No donations yet',
    searchPl: '🔍 Search pledges', openPledges: 'open pledges', paid: '✓ Paid', noPl: 'No open pledges 🎉', pledge: 'Pledge',
    searchAny: '🔍 Search', notYetN: "haven't given yet", firstPrev: 'first those who gave in', inList: '✉ On the list', give: '➕ Record a donation', allGave: 'Everyone has given 🎉 (or the list is empty)',
    fTitleHe: 'Title (Hebrew)', fFirstHe: 'First name (Hebrew)', fLastHe: 'Last name (Hebrew)', fTitleEn: 'Title', fFirstEn: 'First name', fLastEn: 'Last name',
    dupQ: 'There is already a contact with the same phone / email / name:', dupUse: 'OK = choose him (no duplicate) · Cancel = add anyway',
    fPhone: 'Phone', fEmail: 'Email', fAddr: 'Address', fCity: 'City', fState: 'State', fZip: 'Zip', saveGo: '✓ Save and go to donation', saving: 'Saving…', needName: 'A first and last name are required', contactSaved: '👤 Contact saved', editC: '✏ Edit', contactUpd: '✏ Details updated', fWife: "Wife's name", editCT: '✏ Edit details',
    editT: '✏ Fix donation', amountUsd: 'Amount ($)', method: 'Payment method', shownName: 'Name shown (if "Other name")', histNote: 'Every change is kept in the history. If a receipt was already sent and you changed the amount — send a new receipt (📧).',
    cancelDon: '🗑 Cancel donation', closeB: 'Close', save: '✓ Save', saved: '✓ Saved', cancelQ: 'Cancel the donation of', canceled: '🗑 Canceled',
    payT: '✓ Pledge payment', checkIf: 'Check number (if check)', paidOk: '✓ Paid',
    rcT: '📧 Email receipt', noRcPledge: 'An unpaid pledge has no receipt — first "✓ Paid"', hasRc: 'There is already receipt #', otherAmt: 'for a different amount: it will be voided and a new receipt issued', resend: 'it will be sent again',
    toEmail: 'To which email?', send: '📧 Send', sending: 'Sending…', rcSent: 'sent to', rcWord: 'Receipt',
    ded: 'Dedication', dedText: 'Text', yzName: 'Name of the deceased', benBat: 'ben / bas', yzFather: "Father's name", yzRel: 'Relation (for the yahrzeit)', yzDate: 'Yahrzeit date (Hebrew)', noYear: 'No year', orType: 'or type it', yzSaved: "With a date — also saved as a yahrzeit on the donor's card", ok: 'OK', save: 'Save', needName: 'Name of the deceased is missing', badDate: 'Day and month are needed (or neither)', fromTerm: 'from the gabbai terminal', yzFail: 'Yahrzeit not saved', yzAdded: 'Yahrzeit added to the card', dedSaved: 'Dedication saved', dedBtn: '🕯 Dedication',
    renew: '🔑 Renew sign-in', renewed: '🔑 Signed in again',
    byAddr: 'by address', fundNo: 'Voucher / card number', otherFund: 'Other', scan: '📷 Barcode', chkPhoto: '📷 Photo', reading: 'Reading…', readOk: '📷 Filled from the photo — please check', readFail: '📷 Could not read — please fill in',
    s_amt: 'Amount', s_name: 'A-Z', s_date: 'Date', zech: 'Sponsorships', lastGave: 'Last gave', notInYears: 'did not give in',
    cardT: '💳 Card charge', cardNo: 'Card number', exp: 'Exp. (MM/YY)', zip: 'Zip (optional)', charge: '💳 Charge', charging: 'Charging…', cardOk: '✅ Charged',
    otherDev: 'Already charged on another device? Just record', last4: 'Last 4 digits', justRec: '✓ Just record', cardLoading: 'Loading card fields…',
    e_declined: 'Card declined', 'e_need-card': 'Card number or CVV missing', 'e_bad-exp': 'Invalid expiration (MM/YY)', 'e_bad-amount': 'Invalid amount', 'e_not-ready': 'Card processing is not set up yet',
    'e_not-allowed': 'Not allowed to charge', e_offline: 'Offline — a card cannot be charged now', e_busy: 'The charge is already in progress — wait a moment', e_gateway: 'Connection problem with the processor',
    rcAsk: '📧 Receipt', rcTo: 'Send the receipt to this email?', rcYes: '✓ Correct — send receipt', rcNo: "Don't send a receipt", noEmail: 'No email — add an email for the receipt:',
    saveSend: '✓ Save and send', sureNo: 'Are you sure — no receipt?', badEmail: 'The email is not valid', didYouMean: 'Did you mean:', fixIt: 'Yes, fix it', sendAnyway: 'Send anyway',
    emailUpd: '✉ Email updated for', nameOnlyRc: 'Name only: the email is used just for this receipt', rcOffline: 'Receipt — can be sent from "Receipts & fixes" when back online',
    d_normal: 'Normal', d_anon: 'Wishes to remain anonymous', d_name: 'Other name', d_hide: "Don't show", nameOnlyBtn: 'Name only' },
};
const METH = { 'מזומן': { yi: 'קעש', en: 'Cash' }, "צ'ק": { yi: 'טשעק', en: 'Check' }, 'כרטיס אשראי': { yi: 'קרעדיט קארד', en: 'Credit card' }, 'הבטחה': { yi: 'הבטחה', en: 'Pledge' }, 'קרן צדקה': { yi: 'צדקה פאנד', en: 'Charity fund' } };
const CARD = 'כרטיס אשראי'; const CHECK = "צ'ק"; const FUND = 'קרן צדקה';
const FUNDS = ['OJC', 'AK', 'Pledger', "Donors' Fund", 'Matbia', 'ABF', 'אחר'];
const YZ = 'יארצייט';
const MONTHS_HE = ['Tishri', 'Heshvan', 'Kislev', 'Tevet', 'Shevat', 'Adar', 'Adar I', 'Adar II', 'Nisan', 'Iyar', 'Sivan', 'Tamuz', 'Av', 'Elul'].map((k) => monthHe(k));
const YEARS = (() => { const y0 = toHebrew(todayIso()).y; const o = []; for (let y = y0; y >= 5660; y -= 1) o.push(yearLabel(y)); return o; })();
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let LANG = 'he';
const L = () => T[LANG] || T.he;
const mLabel = (m) => (LANG === 'he' ? m : METH[m]?.[LANG] || m);
const nameOf = (c) => {
  if (!c) return '';
  const he = [c.title_he, c.first_name_he, c.last_name_he].filter(Boolean).join(' ').trim();
  const en = [c.title_en, c.first_name_en, c.last_name_en].filter(Boolean).join(' ').trim();
  return (LANG === 'en' ? en || he : he || en) || `#${c.contact_id}`;
};
const contactById = (id) => state.contacts.find((x) => String(x.contact_id) === String(id));
const emailOf = (id) => { const p = state.phones.get(String(id)) || {}; return String(p.email_1 || p.email_2 || '').trim(); };
const phoneOf = (id) => { const p = state.phones.get(String(id)) || {}; return String(p.mobile || p.home_phone || p.wife_mobile || '').trim(); };
const amt = (d) => Number(d.amount_usd) || 0;
const sum = (l) => l.reduce((s, d) => s + amt(d), 0);
const isCard = (m) => /אשראי|card|visa|stripe|sola/i.test(String(m || ''));
const PLEDGE = 'הבטחה';
const DISP = ['normal', 'anon', 'name', 'hide'];
const dName = (k) => L()[`d_${k}`];
const dispOf = (d) => {
  const n = String(d.event_note || '');
  if (/\[hide\]/.test(n)) return { mode: 'hide', name: '' };
  if (/\[anon\]/.test(n)) return { mode: 'anon', name: '' };
  const m = /\[show:([^\]]*)\]/.exec(n);
  return m ? { mode: 'name', name: m[1] } : { mode: 'normal', name: '' };
};
const withDisp = (note, mode, name) => {
  const base = String(note || '').replace(/\s*\[(anon|hide)\]/g, '').replace(/\s*\[show:[^\]]*\]/g, '').trim();
  const tag = mode === 'anon' ? '[anon]' : mode === 'hide' ? '[hide]' : mode === 'name' && name.trim() ? `[show:${name.trim().replace(/[[\]]/g, '')}]` : '';
  return [base, tag].filter(Boolean).join(' ');
};
// ---------- אימייל: בדיקה + שגיאות הקלדה נפוצות ----------
const EMAIL_RE = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[a-z]{2,}$/i;
const DOM_FIX = { 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmail.cpm': 'gmail.com', 'gmai.com': 'gmail.com', 'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmil.com': 'gmail.com', 'yahoo.con': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com', 'hotmail.con': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmial.com': 'hotmail.com', 'outlook.con': 'outlook.com', 'outlok.com': 'outlook.com',
  'icloud.con': 'icloud.com', 'iclod.com': 'icloud.com', 'aol.con': 'aol.com', 'verizon.ent': 'verizon.net', 'optonline.ent': 'optonline.net' };
const typoFix = (e) => {
  const i = e.lastIndexOf('@'); if (i < 1) return '';
  const u = e.slice(0, i); const dm = e.slice(i + 1).toLowerCase();
  if (DOM_FIX[dm]) return `${u}@${DOM_FIX[dm]}`;
  return /\.(con|cmo|ocm|comm|vom|xom)$/.test(dm) ? `${u}@${dm.replace(/\.(con|cmo|ocm|comm|vom|xom)$/, '.com')}` : '';
};
// ---------- השרת (guard) + iFields של Sola ----------
async function guard(body) {
  const r = await fetch(CONFIG.MOSAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, token: currentToken() }) });
  return r.json();
}
const IF_VERSIONS = ['2.15.2401.3101', '2.15.2309.2601', '2.14.2211.1101', '2.6.2006.0102'];
let IF_VER = ''; let IF_KEY = null;
function loadIfields() {
  if (window.setAccount && IF_VER) return Promise.resolve(IF_VER);
  return IF_VERSIONS.reduce((p, v) => p.catch(() => new Promise((ok, no) => {
    const sc = document.createElement('script'); sc.src = `https://cdn.cardknox.com/ifields/${v}/ifields.min.js`;
    sc.onload = () => { IF_VER = v; ok(v); }; sc.onerror = () => { sc.remove(); no(new Error('gateway')); };
    document.head.append(sc);
  })), Promise.reject(new Error('start')));
}
async function ifReady() {
  if (IF_KEY === null) { const r = await guard({ action: 'tmCard', op: 'key' }); if (r.error) throw new Error(r.error); IF_KEY = r.pay && r.ifields ? r.ifields : ''; }
  if (!IF_KEY) throw new Error('not-ready');
  await loadIfields();
}
const dispLabel = (d) => { const x = dispOf(d); return x.mode === 'normal' ? '' : x.mode === 'name' ? `📺 ${x.name}` : `📺 ${dName(x.mode)}`; };

export async function openTerminal(c, { ui, kiosk = false, lang = '' } = {}) {
  const LS = 'tm-lang';
  let saved = ''; try { saved = localStorage.getItem(LS) || ''; } catch { /* */ }
  LANG = [lang, saved, getLang()].find((x) => ['he', 'yi', 'en'].includes(x)) || 'he';
  const setLangT = (x) => { LANG = x; try { localStorage.setItem(LS, x); } catch { /* */ } el.dir = LANG === 'en' ? 'ltr' : 'rtl'; el.lang = LANG; };
  const toast = (m, k) => ui?.toast?.(m, k);
  const errMsg = (e) => (ui?.friendlyError ? ui.friendlyError(e) : String(e?.message || e));
  await loadSettings().catch(() => {});
  const S = settingsOf(c);
  const org = campaignOrg(c.name) || c.org || '';
  const methods = (S.methods && S.methods.length ? S.methods : ['מזומן', CHECK, CARD]).filter((m) => m !== PLEDGE && m !== FUND).concat(FUND);
  const tiers = (S.tiers || []).filter((x) => x.name);
  const quick = [18, 36, 54, 100, 180, 360, 500, 1000];
  // תורמי הסדרה ב-N השנים האחרונות (הגדרת הקמפיין: years_back, ברירת מחדל 3) — התרומה האחרונה של כל אחד
  const NB = Math.max(1, Number(S.years_back) || 3);
  const Y = c.kind === 'yearly' ? yearFromLabel(c.year) : 0;
  const pastY = new Map(c.kind === 'yearly' ? allCampaigns().filter((x) => x.kind === 'yearly' && x.series === c.series && yearFromLabel(x.year) < Y && yearFromLabel(x.year) >= Y - NB).map((x) => [x.name, x]) : []);
  let lastMap = new Map(); // contact_id → { y, year, amt }
  const buildLast = () => {
    const m = new Map();
    state.donations.forEach((d) => {
      const p = pastY.get(d.campaign); if (!p || !d.contact_id || !(amt(d) > 0)) return;
      const k = String(d.contact_id); const y = yearFromLabel(p.year); const o = m.get(k);
      if (!o || y > o.y) m.set(k, { y, year: p.year, amt: amt(d) }); else if (y === o.y) o.amt += amt(d);
    });
    lastMap = m;
  };
  buildLast();
  const lastOf = (cid) => lastMap.get(String(cid)) || null;
  const lastTxt = (o) => `${L().lastGave}: ${money(o.amt)} (${o.year})`;
  const loc = () => (LANG === 'en' ? 'en' : 'he');
  // ---------- מיון הרשימות (נזכר בטאבלט לכל רשימה) ----------
  const SK = 'tm-sort';
  let SORT = {}; try { SORT = JSON.parse(localStorage.getItem(SK) || '{}') || {}; } catch { /* */ }
  const SDEF = { list: { k: 'date', dir: -1 }, pledges: { k: 'date', dir: -1 }, notyet: { k: 'amt', dir: -1 } };
  const sortOf = (tab) => SORT[tab] || SDEF[tab];
  const sortBar = (tab, keys) => `<div class="tm-sort">${keys.map((k) => { const x = sortOf(tab); const on = x.k === k;
    return `<button type="button" data-sort="${k}" class="${on ? 'on' : ''}">${h(L()[`s_${k}`])} <b>${on ? (x.dir < 0 ? '↓' : '↑') : '↕'}</b></button>`; }).join('')}</div>`;
  const sorted = (tab, l, get) => {
    const x = sortOf(tab);
    const f = x.k === 'amt' ? (a, b) => get.amt(a) - get.amt(b) : x.k === 'name' ? (a, b) => String(get.name(a)).localeCompare(String(get.name(b)), loc()) : (a, b) => String(get.date(a)).localeCompare(String(get.date(b)));
    return l.slice().sort((a, b) => x.dir * f(a, b) || String(get.name(a)).localeCompare(String(get.name(b)), loc()));
  };
  let inv = [];
  invitesOf(c.name).then((r) => { inv = r || []; if (st.tab === 'notyet') drawBody(); }).catch(() => {});

  // ---------- תור לשמירה בלי אינטרנט ----------
  const QK = `tm-q:${c.name}`;
  const qGet = () => { try { return JSON.parse(localStorage.getItem(QK) || '[]'); } catch { return []; } };
  const qSet = (l) => { try { localStorage.setItem(QK, JSON.stringify(l)); } catch { /* */ } };
  let online = navigator.onLine;
  let flushing = false;
  let lastErr = ''; // למה התרומות שממתינות לא עלו (מוצג למעלה, כדי שיהיה ברור מה קרה)
  const mine = () => state.donations.filter((d) => d.campaign === c.name && amt(d) > 0);
  const hasTok = (tok) => state.donations.some((d) => String(d.event_note || '').includes(`[q:${tok}]`));
  const refresh = async () => {
    dirtyTabs.add('Donations'); dirtyTabs.add('Receipts');
    await loadAll();
    buildLast();
    online = true;
  };
  const flush = async () => {
    if (flushing || !qGet().length || !navigator.onLine || !authOk()) return;
    flushing = true;
    try {
      await refresh();
      let l = qGet();
      while (l.length) {
        const d = l[0];
        if (!hasTok(d._tok)) { const { _tok, _name, _yz, ...rest } = d; await saveDonation(rest); if (_yz && _yz.length) await saveYz(rest.contact_id, _yz); }
        l = qGet().filter((x) => x._tok !== d._tok);
        qSet(l);
      }
      await refresh();
      lastErr = '';
      toast(L().allUp);
    } catch (e) { online = false; lastErr = errMsg(e); console.warn('[terminal] flush failed', e); } finally { flushing = false; drawHead(); }
  };

  // ---------- 🔑 הכניסה (Google נותנת שעה): מחדשים רק ברגע פנוי — מעבר לשונית, סגירת חלון הקבלה, לחיצה על החיפוש.
  //   חייב להיקרא ישר מלחיצה (אחרת הדפדפן חוסם את החלון הקטן של Google). באמצע הקלדה — לא.
  const NEAR = 10 * 60 * 1000;
  let renewing = false;
  const authOk = () => tokenLeft() > 60 * 1000;
  function renewMaybe(force = false) {
    if (renewing || !navigator.onLine || (!force && tokenLeft() > NEAR)) return;
    renewing = true;
    requestToken('').then(() => { toast(L().renewed); drawHead(); flush(); })
      .catch(() => { /* הכפתור 🔑 למעלה נשאר */ })
      .finally(() => { renewing = false; drawHead(); });
  }

  // ---------- מצב ----------
  const st = { tab: 'new', q: '', who: null, ext: '', amt: '', tier: '', inst: 0, method: methods[0], check: '', note: '', disp: 'normal', dispName: '', lq: '', busy: false, fund: '', fundNo: '', img: '', reading: false, deds: [], editId: '' };
  const resetForm = () => Object.assign(st, { q: '', who: null, ext: '', amt: '', tier: '', inst: 0, method: methods[0], check: '', note: '', disp: 'normal', dispName: '', fund: '', fundNo: '', img: '', reading: false, deds: [] });
  const card = { ready: false, box: null };
  const donorKey = (d) => (d.contact_id ? `c:${d.contact_id}` : `n:${String(d.donor_name || '').trim()}`);
  const labelOf = (d) => (d.contact_id ? nameOf(contactById(d.contact_id)) : String(d.donor_name || '').trim()) || '—';
  const nowOf = (cid) => mine().filter((d) => String(d.contact_id) === String(cid));

  const el = document.createElement('div');
  el.className = `tm-root${kiosk ? ' tm-kiosk' : ''}`;
  el.dir = LANG === 'en' ? 'ltr' : 'rtl'; el.lang = LANG;
  el.innerHTML = '<div class="tm-frame"><header class="tm-head"></header><nav class="tm-nav"></nav><main class="tm-body"></main></div>';
  document.body.append(el);
  document.body.classList.add('tm-open');
  const headEl = $('.tm-head', el); const bodyEl = $('.tm-body', el); const navEl = $('.tm-nav', el);

  // ---------- שורה עליונה ----------
  function drawHead() {
    const l = mine(); const q = qGet();
    const paid = l.filter((d) => isTrue(d.is_paid));
    const cash = sum(paid.filter((d) => d.payment_method === 'מזומן')) + sum(q.filter((d) => d.payment_method === 'מזומן'));
    const chk = sum(paid.filter((d) => d.payment_method === 'צ\'ק')) + sum(q.filter((d) => d.payment_method === 'צ\'ק'));
    const card = sum(paid.filter((d) => isCard(d.payment_method))) + sum(q.filter((d) => isCard(d.payment_method)));
    const pl = sum(l.filter((d) => !isTrue(d.is_paid))) + sum(q.filter((d) => !isTrue(d.is_paid)));
    const net = navigator.onLine && online;
    headEl.innerHTML = `<b class="tm-title">${h(S.name_he || c.name)}</b>
      <span class="tm-tot">${money(sum(l) + sum(q))}</span>
      <span class="tm-sm">${L().cash} ${money(cash)} · ${L().checks} ${money(chk)} · ${L().card} ${money(card)} · ${L().openPl} ${money(pl)}</span>
      <span class="spacer"></span>
      <span class="tm-net ${net ? 'ok' : 'off'}"${!net && lastErr ? ` title="${h(lastErr)}"` : ''}>${net ? L().online : L().offline}${q.length ? ` · ⏳ ${q.length} ${L().waiting}` : ''}${!net && lastErr && navigator.onLine ? ` · <small>${h(lastErr.slice(0, 60))}</small>` : ''}</span>
      <span class="tm-lang">${[['he', 'עב'], ['yi', 'יי'], ['en', 'EN']].map(([k, n]) => `<button type="button" data-lang="${k}" class="${LANG === k ? 'on' : ''}">${n}</button>`).join('')}</span>
      ${authOk() ? '' : `<button type="button" class="tm-renew" data-renew>${L().renew}</button>`}
      ${kiosk && !deviceMode() && state.isAdmin ? `<button type="button" class="tm-renew" data-pair>${L().pair}</button>` : ''}${deviceMode() ? `<span class="tm-dev" title="${h(L().paired)}">🔐</span>` : ''}
      ${kiosk ? '' : `<button type="button" class="tm-x" data-exit>${L().close}</button>`}`;
  }
  // ---------- הלשוניות (מתחת לשורה האדומה) ----------
  const TABS = [['new', '➕'], ['list', '🧾'], ['pledges', '🤝'], ['notyet', '⏳'], ['contact', '👤']];
  function drawNav() {
    navEl.innerHTML = `${TABS.map(([k, i]) => `<button type="button" data-tab="${k}" class="${st.tab === k ? 'on' : ''}"><span>${i}</span>${h(L()[k])}</button>`).join('')}<button type="button" class="tm-rl" data-reload title="${h(L().reload)}" aria-label="${h(L().reload)}"><span>⟳</span></button>`;
  }

  // ---------- ➕ תרומה חדשה ----------
  // ---------- 🕯 הקדשות (לזכות / לע"נ / לרפו"ש / אחר) — כמה לתרומה; לע"נ גם יארצייט בכרטיס התורם ----------
  const DED = ['לזכות', 'לע"נ', 'לרפו"ש', 'אחר'];
  const LAN = 'לע"נ';
  const yzDate = (z) => (z && z.d && z.m ? [hebrewNumber(Number(z.d)), z.m, z.y].filter(Boolean).join(' ') : '');
  const encDeds = (l) => ({ dedication_type: l.map((x) => (x.ty === 'אחר' ? '' : x.ty)).join(' | '), dedication_text: l.map((x) => x.tx).join(' | ') });
  const decDeds = (d) => {
    const tt = String(d.dedication_type || '').split('|').map((s) => s.trim());
    const xx = String(d.dedication_text || '').split('|').map((s) => s.trim());
    return xx.map((tx, i) => ({ ty: (i < tt.length ? tt[i] : '') || 'אחר', tx })).filter((x) => x.tx);
  };
  const dedLine = (d) => decDeds(d).map((x) => `${x.ty === 'אחר' ? '' : `${x.ty} `}${x.tx}`).join(' · ');
  const gem = (s) => { const V = { א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9, י: 10, כ: 20, ך: 20, ל: 30, מ: 40, ם: 40, נ: 50, ן: 50, ס: 60, ע: 70, פ: 80, ף: 80, צ: 90, ץ: 90, ק: 100, ר: 200, ש: 300, ת: 400 }; return [...String(s || '')].reduce((a, ch) => a + (V[ch] || 0), 0); };
  /** "י"ז תמוז" / "יז תמוז תשפ"ה" / "17 תמוז" → { d, m, y } */
  const parseYz = (s) => {
    const t = String(s || '').replace(/[״“”]/g, '"').replace(/[׳’]/g, "'").replace(/\s+/g, ' ').trim();
    const m = MONTHS_HE.slice().sort((a, b) => b.length - a.length).find((x) => t.includes(x));
    if (!m) return null;
    const [a, b = ''] = t.split(m);
    const dd = /\d/.test(a) ? Number(a.replace(/\D/g, '')) : gem(a);
    if (!(dd >= 1 && dd <= 30)) return null;
    const y = b.trim() ? (yearFromLabel(b.trim()) ? b.trim() : '') : '';
    return { d: dd, m, y };
  };
  const dedChips = (l, pre = '') => `${l.map((x, i) => `<div class="tm-ded"><b>${h(x.ty === 'אחר' ? '' : x.ty)}</b> <bdi>${h(x.tx)}</bdi>${x.yz && x.yz.d ? ` <small>· ${h(yzDate(x.yz))}</small>` : ''}
      <span class="spacer"></span><button type="button" data-${pre}dedit="${i}" aria-label="edit">✎</button><button type="button" data-${pre}ddel="${i}" aria-label="remove">✕</button></div>`).join('')}
    <div class="tm-dbtns">${DED.map((ty) => `<button type="button" data-${pre}dadd="${h(ty)}">${l.length ? '＋ ' : ''}${h(ty)}</button>`).join('')}</div>`;
  /** חלון להקדשה אחת. ok(ded) */
  function openDed(ded, ty0, ok) {
    const x = ded ? JSON.parse(JSON.stringify(ded)) : { ty: ty0, tx: '', yz: null };
    const z = x.yz || {};
    const rels = state.lists.occasion_relation || [];
    const ph = { 'לזכות': 'ר\' יעקב בן שרה וכל משפחתו', 'לרפו"ש': 'פלוני בן פלונית', 'אחר': 'להצלחת …' };
    const dlg = dialog(`🕯 ${L().ded}`, `<form class="tm-eform" novalidate>
      <div class="tm-dbtns" data-tys>${DED.map((t2) => `<button type="button" data-ty="${h(t2)}" class="${t2 === x.ty ? 'on' : ''}">${h(t2)}</button>`).join('')}</div>
      <div data-plain><label>${L().dedText}<input class="tm-in" name="tx" value="${h(x.ty === LAN ? '' : x.tx)}" placeholder="${h(ph[x.ty] || '')}"></label></div>
      <div data-lan>
        <div class="tm-g3"><label>${L().yzName}<input class="tm-in" name="nm" value="${h(z.name || '')}" placeholder="ר' יעקב"></label>
          <label>${L().benBat}<select class="tm-in" name="bb"><option${z.bb !== 'בת' ? ' selected' : ''}>בן</option><option${z.bb === 'בת' ? ' selected' : ''}>בת</option></select></label>
          <label>${L().yzFather}<input class="tm-in" name="fa" value="${h(z.fa || '')}" placeholder="ר' משה"></label></div>
        <label>${L().yzRel}<input class="tm-in" name="rel" list="tm-rels" value="${h(z.rel || '')}" autocomplete="off"></label>
        <datalist id="tm-rels">${rels.map((r) => `<option value="${h(r)}">`).join('')}</datalist>
        <p class="tm-lbl small">${L().yzDate}</p>
        <div class="tm-row tm-nowrap"><select class="tm-in" name="d"><option value=""></option>${Array.from({ length: 30 }, (_, i) => i + 1).map((n) => `<option value="${n}"${Number(z.d) === n ? ' selected' : ''}>${hebrewNumber(n)}</option>`).join('')}</select>
          <select class="tm-in" name="m"><option value=""></option>${MONTHS_HE.map((m) => `<option${m === z.m ? ' selected' : ''}>${h(m)}</option>`).join('')}</select>
          <select class="tm-in" name="y"><option value="">${L().noYear}</option>${YEARS.map((y) => `<option${y === z.y ? ' selected' : ''}>${h(y)}</option>`).join('')}</select></div>
        <label>${L().orType}<input class="tm-in" name="typed" placeholder='י"ז תמוז' autocomplete="off"></label>
        <p class="muted small">${L().yzSaved}</p>
      </div>
      <p class="tm-err" data-msg></p>
      <div class="tm-row"><button type="button" class="tm-b ghost" data-close>${L().closeB}</button><span class="spacer"></span><button type="submit" class="tm-go sm">✓ ${L().ok}</button></div></form>`);
    const f = $('form', dlg); const el2 = (n) => f.elements.namedItem(n);
    const show = () => { $('[data-plain]', dlg).hidden = x.ty === LAN; $('[data-lan]', dlg).hidden = x.ty !== LAN; el2('tx').placeholder = ph[x.ty] || ''; $$('[data-ty]', dlg).forEach((b) => b.classList.toggle('on', b.dataset.ty === x.ty)); };
    show();
    $('[data-tys]', dlg).onclick = (e) => { const b = e.target.closest('[data-ty]'); if (b) { x.ty = b.dataset.ty; show(); } };
    el2('typed').addEventListener('input', () => {
      const p = parseYz(el2('typed').value); if (!p) return;
      el2('d').value = String(p.d); el2('m').value = p.m; if (p.y) el2('y').value = p.y;
    });
    $('[data-close]', dlg).onclick = () => dlg.close();
    setTimeout(() => (x.ty === LAN ? el2('nm') : el2('tx')).focus(), 50);
    f.onsubmit = (e) => {
      e.preventDefault();
      if (x.ty === LAN) {
        const yz = { name: el2('nm').value.trim(), bb: el2('bb').value, fa: el2('fa').value.trim(), rel: el2('rel').value.trim(), d: el2('d').value, m: el2('m').value, y: el2('y').value };
        if (!yz.name) { $('[data-msg]', dlg).textContent = L().needName; el2('nm').focus(); return; }
        if ((yz.d && !yz.m) || (!yz.d && yz.m)) { $('[data-msg]', dlg).textContent = L().badDate; return; }
        const zl = /ז"?ל$/.test(yz.fa || yz.name) ? '' : ' ז"ל';
        x.tx = `${yz.name}${yz.fa ? ` ${yz.bb} ${yz.fa}` : ''}${zl}`;
        x.yz = yz;
      } else {
        x.tx = el2('tx').value.trim(); x.yz = null;
        if (!x.tx) { dlg.close(); return; } // לא כתבו → בלי
      }
      dlg.close(); ok(x);
    };
  }
  /** לע"נ עם תאריך → יארצייט בכרטיס של התורם (אם עוד אין) */
  async function saveYz(cid, l) {
    if (!cid) return 0;
    let n = 0;
    for (const x of l) {
      const z = x.yz; if (x.ty !== LAN || !z || !z.name || !z.d || !z.m) continue;
      const same = (state.occasions || []).some((o) => String(o.contact_id) === String(cid) && o.occasion_type === YZ
        && String(o.person_name || '').trim() === z.name && String(o.father_name || '').trim() === z.fa);
      if (same) continue;
      try {
        await saveOccasion({ contact_id: Number(cid), occasion_type: YZ, relation: z.rel, person_name: z.name, ben_bat: z.bb, father_name: z.fa, hebrew_day: Number(z.d), hebrew_month: z.m, hebrew_year: z.y || '', note: `${L().fromTerm} · ${c.name}` });
        n += 1;
      } catch (e) { toast(`⚠ ${L().yzFail}: ${errMsg(e)}`, 'error'); }
    }
    if (n) { dirtyTabs.add('Occasions'); toast(`🕯 ${L().yzAdded}${n > 1 ? ` (${n})` : ''}`); }
    return n;
  }
  /** 🕯 תיקון / הוספה של הקדשות לתרומה קיימת (מ"קבלות ותיקונים") */
  function openDedsFor(d) {
    let l = decDeds(d);
    const dlg = dialog(`🕯 ${L().ded} — ${h(labelOf(d))} · ${money(amt(d))}`, `<div data-dl></div>
      <div class="tm-row"><button type="button" class="tm-b ghost" data-close>${L().closeB}</button><span class="spacer"></span><button type="button" class="tm-go sm" data-save>✓ ${L().save}</button></div>`);
    const draw = () => { $('[data-dl]', dlg).innerHTML = `<div class="tm-deds">${dedChips(l, 'x')}</div>`; };
    draw();
    $('[data-close]', dlg).onclick = () => dlg.close();
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const D = b.dataset;
      if (D.xdadd) openDed(null, D.xdadd, (x) => { l.push(x); draw(); });
      else if (D.xdedit !== undefined) openDed(l[Number(D.xdedit)], '', (x) => { l[Number(D.xdedit)] = x; draw(); });
      else if (D.xddel !== undefined) { l.splice(Number(D.xddel), 1); draw(); }
    });
    $('[data-save]', dlg).onclick = async () => {
      const { _row, ...rest } = d;
      try {
        await saveDonation({ ...rest, ...encDeds(l) });
        dlg.close(); toast(`🕯 ${L().dedSaved}`);
        await saveYz(d.contact_id, l);
        refresh().catch(() => {}).finally(() => { if (st.tab === 'list') drawBody(); });
      } catch (e) { toast(`❌ ${errMsg(e)}`, 'error'); }
    };
  }

  // ---------- חיפוש: שם (עברית + אנגלית, תמיד), ואחריו כתובת / אימייל / שם האישה ----------
  const norm = (s) => String(s || '').toLowerCase().replace(/["'׳״`’]/g, '').replace(/\s+/g, ' ').trim();
  const nameHay = (x) => norm([x.title_he, x.first_name_he, x.last_name_he, x.title_en, x.first_name_en, x.last_name_en, x.legal_first_name].join(' '));
  const otherHay = (x) => {
    const p = state.phones.get(String(x.contact_id)) || {};
    return { addr: norm([x.address, x.city, x.state, x.zip].join(' ')), email: norm([p.email_1, p.email_2].join(' ')), wife: norm([x.wife_name_he, x.wife_name_en].join(' ')) };
  };
  const results = (q) => {
    q = q.trim();
    if (q.length < 2) return [];
    const dg = q.replace(/\D/g, '');
    const invIds = new Set(inv.filter((r) => r.contact_id).map((r) => String(r.contact_id)));
    const ws = norm(q).split(' ').filter(Boolean);
    const out = [];
    state.contacts.forEach((x) => {
      if (dg.length >= 4 && dg.length >= q.replace(/[\s()+-]/g, '').length - 1) {
        const p = state.phones.get(String(x.contact_id)) || {};
        if (['mobile', 'home_phone', 'wife_mobile', 'other_phone'].some((k) => String(p[k] || '').replace(/\D/g, '').includes(dg))) out.push([x, 0, '']);
        return;
      }
      const nh = nameHay(x);
      if (ws.every((w) => nh.includes(w))) { out.push([x, 0, '']); return; }
      const o = otherHay(x);
      const all = `${nh} ${o.addr} ${o.email} ${o.wife}`;
      if (!ws.every((w) => all.includes(w))) return;
      const miss = ws.filter((w) => !nh.includes(w));
      const why = miss.some((w) => o.email.includes(w)) ? 'email' : miss.some((w) => o.wife.includes(w)) ? 'wife' : 'addr';
      out.push([x, 1, why]);
    });
    // שם קודם; בכל קבוצה — שנתי: מי שתרם ב-N השנים האחרונות קודם (חד-פעמי: המוזמנים), ואז לפי השם
    const grp = (x) => (c.kind === 'yearly' ? (lastOf(x.contact_id) ? 0 : 1) : (invIds.has(String(x.contact_id)) ? 0 : 1));
    return out.map(([x, k, why]) => ({ x, k, why, g: grp(x), n: nameOf(x) })).sort((a, b) => a.k - b.k || a.g - b.g || a.n.localeCompare(b.n, loc())).slice(0, 40);
  };
  const WHY = { addr: '📍', email: '✉', wife: '👩' };
  function c1Html() {
    const lo = st.who ? lastOf(st.who.contact_id) : null;
    const pv = lo ? lo.amt : 0;
    const nw = st.who ? nowOf(st.who.contact_id) : [];
    const body = st.who ? `<div class="tm-who">
        <b class="tm-wn">${h(nameOf(st.who))}</b>
        <small><bdi>${h([st.who.address, st.who.city].filter(Boolean).join(', '))}</bdi>${phoneOf(st.who.contact_id) ? ` · <span dir="ltr">${h(phoneOf(st.who.contact_id))}</span>` : ''}</small>
        ${c.kind === 'yearly' ? `<div class="tm-fact">${lo ? `${L().lastGave}: <b>${money(lo.amt)}</b> (<bdi>${h(lo.year)}</bdi>)` : `${L().notInYears} ${NB} ${LANG === 'en' ? 'years' : LANG === 'yi' ? 'יאר' : 'שנים'}`}</div>` : ''}
        <div class="tm-fact">${L().thisYear}: <b>${nw.length ? `${money(sum(nw))} (${nw.length})` : L().notYetGiven}</b></div>
        <div class="tm-row">${pv ? `<button type="button" class="tm-b" data-same="${pv}">${L().sameAs} · ${money(pv)}</button>` : ''}
          <button type="button" class="tm-b ghost" data-editc>${L().editC}</button>
          <button type="button" class="tm-b ghost" data-clear>${L().other}</button></div></div>`
      : st.ext ? `<div class="tm-who"><b class="tm-wn">${h(st.ext)}</b><small>${L().nameOnlyNote}</small>
          <div class="tm-row"><button type="button" class="tm-b ghost" data-clear>${L().other}</button></div></div>`
      : `<div class="tm-res">${results(st.q).map(({ x, why }) => {
          const o = lastOf(x.contact_id); const nw2 = nowOf(x.contact_id); const oh = why ? otherHay(x) : null;
          const whyTxt = why === 'email' ? (state.phones.get(String(x.contact_id)) || {}).email_1 || (state.phones.get(String(x.contact_id)) || {}).email_2 : why === 'wife' ? [x.wife_name_he, x.wife_name_en].filter(Boolean).join(' / ') : '';
          return `<button type="button" class="tm-r${o ? ' gave' : ''}" data-id="${h(x.contact_id)}"><b>${h(nameOf(x))}</b> <small><bdi>${h([x.address, x.city].filter(Boolean).join(', '))}</bdi></small>
            ${why && why !== 'addr' && oh ? `<small class="tm-why">${WHY[why]} <bdi>${h(whyTxt)}</bdi></small>` : ''}${why === 'addr' ? `<small class="tm-why">${WHY.addr} ${h(L().byAddr)}</small>` : ''}
            ${o || nw2.length ? `<small class="tm-gv">${o ? `<bdi>${h(lastTxt(o))}</bdi>` : ''}${o && nw2.length ? ' · ' : ''}${nw2.length ? `<b>${L().thisYear}: ${money(sum(nw2))}</b>` : ''}</small>` : ''}</button>`;
        }).join('') || `<p class="muted">${st.q.trim().length < 2 ? L().typeName : L().notFound}</p>`}</div>
        <div class="tm-row"><button type="button" class="tm-b ghost" data-tab="contact">${L().newContact}</button>
          ${st.q.trim() ? `<button type="button" class="tm-b ghost" data-ext>${L().nameOnlyBtn}: "${h(st.q.trim())}"</button>` : ''}</div>`;
    return `<p class="tm-lbl">${L().who}</p>
        ${st.who || st.ext ? '' : `<input class="tm-in" data-q placeholder="${L().search}" value="${h(st.q)}" autocomplete="off">`}
        ${body}
        ${st.who || st.ext ? `<div class="tm-deds"><p class="tm-lbl small">🕯 ${L().ded}</p>${dedChips(st.deds)}</div>` : ''}`;
  }
  /** הסכום כמו שמוקלד: בלי נקודה → ‎.00 ; עם נקודה → מה שהוקלד אחריה */
  const amtShow = () => {
    const v = st.amt || '0'; const [i, d] = v.split('.');
    return `$${Number(i || 0).toLocaleString('en-US')}.${d === undefined ? '00' : d}`;
  };
  function c2Html() {
    const a = Number(st.amt) || 0;
    return `<p class="tm-lbl">${L().amount}</p>
        <div class="tm-amt" dir="ltr">${amtShow()}</div>
        <div class="tm-pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '.'].map((k) => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>
        <div class="tm-quick">${quick.map((v) => `<button type="button" data-qa="${v}" class="${!st.tier && a === v ? 'on' : ''}">${v.toLocaleString()}</button>`).join('')}</div>
        ${tiers.length ? `<p class="tm-lbl small">${L().zech}</p><div class="tm-tiers">${tiers.map((x) => `<button type="button" data-tier="${h(x.id)}" class="${st.tier === x.id ? 'on' : ''}"><b>${h(x.name)}</b>${x.suggested ? `<small>${money(x.suggested)}</small>` : ''}</button>`).join('')}</div>` : ''}`;
  }
  function c3aHtml() {
    return `<p class="tm-lbl">${L().pay}</p>
        <div class="tm-meth">${[...methods, PLEDGE].map((m) => `<button type="button" data-m="${h(m)}" class="${st.method === m ? 'on' : ''}">${m === PLEDGE ? '🤝 ' : m === FUND ? '🏦 ' : ''}${h(mLabel(m))}</button>`).join('')}</div>
        ${st.method === CHECK ? `<div class="tm-row tm-nowrap"><input class="tm-in" data-chk placeholder="${L().checkNo}" value="${h(st.check)}" inputmode="numeric">
          <button type="button" class="tm-b ghost tm-cam" data-photo="check"${st.reading ? ' disabled' : ''}>${st.reading ? L().reading : L().chkPhoto}</button></div>` : ''}
        ${st.method === FUND ? `<div class="tm-funds">${FUNDS.map((f) => `<button type="button" data-fund="${h(f)}" class="${st.fund === f ? 'on' : ''}">${h(f === 'אחר' ? L().otherFund : f)}</button>`).join('')}</div>
          <div class="tm-row tm-nowrap"><input class="tm-in" data-fno placeholder="${L().fundNo}" value="${h(st.fundNo)}" dir="ltr" autocomplete="off">
          <button type="button" class="tm-b ghost tm-cam" data-photo="voucher"${st.reading ? ' disabled' : ''}>${st.reading ? L().reading : L().scan}</button></div>` : ''}`;
  }
  function c3cHtml() {
    return `<input class="tm-in" data-note placeholder="${L().note}" value="${h(st.note)}">
        <p class="tm-lbl small">${L().onScreen}</p>
        <div class="tm-seg">${DISP.map((k) => `<button type="button" data-disp="${k}" class="${st.disp === k ? 'on' : ''}">${h(dName(k))}</button>`).join('')}</div>
        ${st.disp === 'name' ? `<input class="tm-in" data-dname placeholder="${L().dispName}" value="${h(st.dispName)}">` : ''}`;
  }
  /** חלוקה לתשלומים — כמו בשרת: שווה בשווה, ההפרש של סנטים בתשלום הראשון */
  const instSplit = (a, n) => { const per = Math.floor((a / n) * 100) / 100; return { per, first: Math.round((a - per * (n - 1)) * 100) / 100 }; };
  function c3bHtml() {
    const a = Number(st.amt) || 0;
    const who = st.who || st.ext;
    const isC = st.method === CARD;
    const ok = a && who && !st.busy && (!isC || card.ready) && (st.method !== FUND || st.fund);
    const sp = isC && st.inst > 1 && a ? instSplit(a, st.inst) : null;
    const instRow = isC ? `<div class="tm-inst"><label>💳 ${L().instT} <select class="tm-in" data-inst>${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `<option value="${n}"${(st.inst || 1) === n ? ' selected' : ''}>${n === 1 ? L().instOne : `${n} ${L().instN}`}</option>`).join('')}</select></label>
        ${sp ? `<small>${money(sp.first)} ${L().instNow} · ${st.inst - 1} × ${money(sp.per)} ${L().instMonthly}</small>` : ''}</div>` : '';
    return `${instRow}${isC ? `<button type="button" class="tm-link" data-cardother>${L().otherDev}</button>` : ''}
        <button type="button" class="tm-go${isC ? ' card' : ''}" data-go${ok ? '' : ' disabled'}>${st.busy ? (isC ? L().charging : L().recording) : isC ? `${L().charge} ${a ? money(sp ? sp.first : a) : ''}${sp ? ` (1/${st.inst})` : ''}` : `✓ ${L().record} ${a ? money(a) : ''}`}</button>`;
  }

  // ---------- 🧾 קבלות ותיקונים ----------
  const rcOf = (d) => state.receipts.find((r) => !isTrue(r.void) && String(r.donation_ids || '').split(',').includes(String(d.donation_id)));
  const listFilter = (l) => {
    const q = st.lq.trim().toLowerCase();
    if (!q) return l;
    return l.filter((d) => `${labelOf(d)} ${amt(d)} ${d.payment_method || ''} ${d.payment_note || ''}`.toLowerCase().includes(q));
  };
  const rowHtml = (d, acts) => `<div class="tm-li"><div class="tm-lm"><b>${h(labelOf(d))}</b>
      <small>${[h(String(d.date || '').slice(0, 10)), (isTrue(d.is_paid) ? h(mLabel(d.payment_method || '')) : `<span class="tm-pl">${L().pledge}</span>`) + (d.check_number ? ` #${h(d.check_number)}` : ''), h(String(d.payment_note || '').replace(/\s*·\s*\[inst:[^\]]*\]/, '')), h(dispLabel(d)), dedLine(d) ? `🕯 ${h(dedLine(d))}` : ''].filter(Boolean).join(' · ')}</small></div>
      <span class="tm-la">${money(amt(d))}</span><div class="tm-acts">${acts}</div></div>`;
  const DGET = { amt, name: labelOf, date: (d) => `${String(d.created_at || d.date || '')}#${String(d.donation_id).padStart(8, '0')}` };
  function listHtml() {
    const q = qGet();
    const l = sorted('list', listFilter(mine()), DGET);
    return `<div class="tm-listwrap"><div class="tm-row"><input class="tm-in" data-lq placeholder="${L().searchDon}" value="${h(st.lq)}"><span class="muted">${l.length} ${L().donations}</span><span class="spacer"></span>${sortBar('list', ['amt', 'name', 'date'])}</div>
      <div class="tm-list">${q.map((d) => `<div class="tm-li pend"><div class="tm-lm"><b>${h(d._name || labelOf(d))}</b><small>${L().pending}</small></div><span class="tm-la">${money(amt(d))}</span><div class="tm-acts"></div></div>`).join('')}
        ${l.map((d) => { const r = rcOf(d); return rowHtml(d, `${r ? `<span class="tm-rc">🧾 ${h(r.receipt_no)}</span>` : ''}
          <button type="button" class="tm-b sm" data-rc="${h(d.donation_id)}">${L().receipt}</button><button type="button" class="tm-b sm ghost" data-ded="${h(d.donation_id)}">🕯</button><button type="button" class="tm-b sm ghost" data-edit="${h(d.donation_id)}">${L().fix}</button>`); }).join('') || `<p class="muted">${L().noDon}</p>`}</div></div>`;
  }
  // ---------- 🤝 הבטחות ----------
  const instPlan = (d) => { const m = /\[inst:([^\]]+)\]/.exec(String(d.payment_note || '')); return m ? m[1] : ''; };
  function pledgesHtml() {
    const l = sorted('pledges', listFilter(mine().filter((d) => !isTrue(d.is_paid))), DGET);
    return `<div class="tm-listwrap"><div class="tm-row"><input class="tm-in" data-lq placeholder="${L().searchPl}" value="${h(st.lq)}"><span class="muted">${l.length} ${L().openPledges} · ${money(sum(l))}</span><span class="spacer"></span>${sortBar('pledges', ['amt', 'name', 'date'])}</div>
      <div class="tm-list">${l.map((d) => { const ip = instPlan(d); return rowHtml(d, `<button type="button" class="tm-b sm" data-pay="${h(d.donation_id)}">${L().paid}</button><button type="button" class="tm-b sm ghost" data-edit="${h(d.donation_id)}">${L().fix}</button>${ip ? `<button type="button" class="tm-b sm ghost" data-stopinst="${h(ip)}">${L().stopInst}</button>` : ''}`); }).join('') || `<p class="muted">${L().noPl}</p>`}</div></div>`;
  }
  // ---------- ⏳ מי עוד לא תרם ----------
  function notyetHtml() {
    const gave = new Set(mine().map(donorKey));
    const rows = new Map();
    const lastR = (cid) => (cid ? lastOf(cid) : null);
    inv.forEach((r) => { const k = r.contact_id ? `c:${r.contact_id}` : `n:${String(r.name || '').trim()}`; if (!gave.has(k)) rows.set(k, { k, cid: r.contact_id || '', name: r.contact_id ? nameOf(contactById(r.contact_id)) : r.name, inv: true, lo: lastR(r.contact_id) }); });
    lastMap.forEach((o, cid) => {
      const k = `c:${cid}`;
      if (gave.has(k) || rows.has(k) || !contactById(cid)) return;
      rows.set(k, { k, cid, name: nameOf(contactById(cid)), inv: false, lo: o });
    });
    const q = st.lq.trim().toLowerCase();
    const l = sorted('notyet', [...rows.values()].filter((r) => r.name && (!q || r.name.toLowerCase().includes(q))), { amt: (r) => (r.lo ? r.lo.amt : 0), name: (r) => r.name, date: () => '' });
    return `<div class="tm-listwrap"><div class="tm-row"><input class="tm-in" data-lq placeholder="${L().searchAny}" value="${h(st.lq)}"><span class="muted">${l.length} ${L().notYetN}</span><span class="spacer"></span>${sortBar('notyet', ['amt', 'name'])}</div>
      <div class="tm-list">${l.map((r) => `<div class="tm-li"><div class="tm-lm"><b>${h(r.name)}</b><small>${r.inv ? L().inList : ''}${r.inv && r.lo ? ' · ' : ''}${r.lo ? `<bdi>${h(lastTxt(r.lo))}</bdi>` : ''}${r.cid && phoneOf(r.cid) ? ` · <span dir="ltr">${h(phoneOf(r.cid))}</span>` : ''}</small></div>
        <span class="tm-la">${r.lo ? money(r.lo.amt) : ''}</span><div class="tm-acts">${r.cid ? `<button type="button" class="tm-b sm" data-give="${h(r.cid)}">${L().give}</button>` : ''}</div></div>`).join('') || `<p class="muted">${L().allGave}</p>`}</div></div>`;
  }
  // ---------- 👤 איש קשר חדש ----------
  function contactHtml() {
    const ct = st.editId ? contactById(st.editId) : null;
    const ph = ct ? state.phones.get(String(ct.contact_id)) || {} : {};
    const val = (n) => (ct ? String((n === 'mobile' || n === 'email_1' ? ph[n] : ct[n]) ?? '') : '');
    const f = (n, lab, ex = '') => `<label>${h(lab)}<input class="tm-in" name="${n}" ${ex} value="${h(val(n))}"></label>`;
    return `<form class="tm-cform" data-cform${ct ? ` data-edit="${h(ct.contact_id)}"` : ''}>
      ${ct ? `<p class="tm-lbl">${L().editCT}: <b>${h(nameOf(ct))}</b></p>` : ''}
      <div class="tm-cgrid">${f('title_he', L().fTitleHe, 'dir="rtl" placeholder="הרב / ר\'"')}${f('first_name_he', L().fFirstHe, 'dir="rtl"')}${f('last_name_he', L().fLastHe, 'dir="rtl"')}
        ${f('title_en', L().fTitleEn, 'dir="ltr" placeholder="Rabbi / Mr."')}${f('first_name_en', L().fFirstEn, 'dir="ltr"')}${f('last_name_en', L().fLastEn, 'dir="ltr"')}
        ${f('mobile', L().fPhone, 'dir="ltr" inputmode="tel"')}${f('email_1', L().fEmail, 'dir="ltr" type="email"')}${f('address', L().fAddr, 'dir="ltr"')}
        ${f('city', L().fCity, 'dir="ltr"')}${f('state', L().fState, 'dir="ltr" placeholder="NY"')}${f('zip', L().fZip, 'dir="ltr" inputmode="numeric"')}
        ${f('wife_name_he', L().fWife, 'dir="rtl"')}</div>
      <div class="tm-row"><span class="spacer"></span><button type="submit" class="tm-go sm">${L().saveGo}</button></div></form>`;
  }

  function drawBody() {
    const ae = document.activeElement;
    const keep = ae && el.contains(ae) && ae.matches('input') ? { sel: ae.dataset.q !== undefined ? '[data-q]' : ae.dataset.lq !== undefined ? '[data-lq]' : null, pos: ae.selectionStart } : null;
    if (st.tab === 'new') {
      // ➕ מסגרת קבועה: רק התוכן מתעדכן — כדי ששדות הכרטיס (Sola) לא ייטענו מחדש בכל לחיצה
      if (!$('.tm-new', bodyEl)) {
        bodyEl.innerHTML = `<div class="tm-new"><section class="tm-col" data-c1></section><section class="tm-col" data-c2></section>
          <section class="tm-col tm-c3"><div class="tm-c3in"><div class="tm-stack" data-c3a></div><div class="tm-cardbox" data-cardbox hidden></div><div class="tm-stack" data-c3c></div></div><div class="tm-stack" data-c3b></div></section></div>`;
        card.ready = false; card.box = null;
      }
      $('[data-c1]', bodyEl).innerHTML = c1Html();
      $('[data-c2]', bodyEl).innerHTML = c2Html();
      $('[data-c3a]', bodyEl).innerHTML = c3aHtml();
      $('[data-c3c]', bodyEl).innerHTML = c3cHtml();
      const cb = $('[data-cardbox]', bodyEl);
      cb.hidden = st.method !== CARD;
      if (st.method === CARD) cardSetup(cb);
      $('[data-c3b]', bodyEl).innerHTML = c3bHtml();
    } else bodyEl.innerHTML = { list: listHtml, pledges: pledgesHtml, notyet: notyetHtml, contact: contactHtml }[st.tab]();
    if (keep?.sel) { const i = $(keep.sel, bodyEl); if (i) { i.focus(); try { i.setSelectionRange(keep.pos, keep.pos); } catch { /* */ } } }
  }
  const drawAll = () => { drawHead(); drawNav(); drawBody(); };

  // ---------- פעולות ----------
  function buildDon() {
    const a = Number(st.amt) || 0;
    if (!a || !(st.who || st.ext) || st.busy) return null;
    const pledge = st.method === PLEDGE; const today = todayIso();
    const tok = Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
    const tierTag = st.tier ? ` [tier:${st.tier}]` : '';
    const d = {
      contact_id: st.who ? Number(st.who.contact_id) : '', donor_name: st.who ? '' : st.ext, date: today, hebrew_date: formatHebrew(toHebrew(today)),
      event_tags: c.event_tags || '', event_year: c.year || '', event_note: withDisp(`טאבלט${tierTag}${st.img ? ` [img:${st.img}]` : ''} [q:${tok}]`, st.disp, st.dispName), campaign: c.name, org,
      amount_usd: a, is_paid: !pledge, paid_date: pledge ? '' : today, payment_method: pledge ? '' : st.method,
      check_number: st.method === CHECK ? st.check.trim() : '',
      payment_note: [st.method === FUND ? `${st.fund === 'אחר' ? FUND : st.fund}${st.fundNo.trim() ? ` #${st.fundNo.trim()}` : ''}` : '', st.note.trim()].filter(Boolean).join(' · '),
    };
    if (st.method === FUND && !st.fund) return null;
    if (st.deds.length) Object.assign(d, encDeds(st.deds));
    return { d, a, tok, name: st.who ? nameOf(st.who) : st.ext, who: st.who, deds: st.deds.slice() };
  }
  /** אחרי שנרשמה תרומה ששולמה: לרענן ברקע, ולשאול על הקבלה */
  function afterPaid(id, x) {
    const p = refresh().catch(() => {}).finally(() => { drawHead(); if (st.tab !== 'new') drawBody(); });
    askReceipt({ ...x.d, donation_id: id }, p);
  }
  async function record() {
    const x = buildDon(); if (!x) return;
    if (st.method === CARD) { chargeInline(x); return; }
    const { d, a, tok, name } = x;
    // ⚡ תרומה ששולמה (עם חיבור): חלון הקבלה נפתח מיד, והשמירה רצה ברקע — הקבלה יוצאת כשהשמירה גמרה
    if (isTrue(d.is_paid) && navigator.onLine) {
      resetForm(); drawAll();
      const saving = (async () => {
        try {
          const nid = await saveDonation(d);
          online = true;
          if (x.deds.length) saveYz(d.contact_id, x.deds);
          toast(`✅ ${L().recorded} ${money(a)} — ${name}`);
          refresh().catch(() => {}).finally(() => { drawHead(); if (st.tab !== 'new') drawBody(); });
          return { id: nid };
        } catch (err) {
          online = false;
          qSet([...qGet(), { ...d, _tok: tok, _name: name, _yz: x.deds.filter((y) => y.yz) }]);
          toast(`${L().savedOffline}: ${money(a)} — ${name}`);
          drawHead(); if (st.tab !== 'new') drawBody();
          throw err;
        }
      })();
      saving.catch(() => {});
      askReceipt({ ...d, donation_id: '' }, saving);
      return;
    }
    st.busy = true; drawBody();
    let id = '';
    try {
      if (!navigator.onLine) throw new Error('offline');
      id = await saveDonation(d);
      online = true;
      if (x.deds.length) saveYz(d.contact_id, x.deds);
      resetForm(); st.busy = false;
      toast(`✅ ${L().recorded} ${money(a)} — ${name}`);
    } catch {
      online = false;
      qSet([...qGet(), { ...d, _tok: tok, _name: name, _yz: x.deds.filter((y) => y.yz) }]);
      resetForm(); st.busy = false;
      toast(`${L().savedOffline}: ${money(a)} — ${name}${isTrue(d.is_paid) ? ` · ${L().rcOffline}` : ''}`);
    }
    drawAll();
    if (id && isTrue(d.is_paid)) afterPaid(id, x);
    else {
      if (id) refresh().catch(() => {}).finally(() => { drawHead(); if (st.tab !== 'new') drawBody(); });
      $('[data-q]', bodyEl)?.focus();
    }
  }

  // ---------- 📧 אחרי תרומה ששולמה: האם האימייל נכון ולשלוח קבלה ----------
  async function updateEmail(ct, to) {
    const p = { ...(state.phones.get(String(ct.contact_id)) || {}) }; delete p._row;
    const e1 = String(p.email_1 || '').trim(); const e2 = String(p.email_2 || '').trim();
    if (e1.toLowerCase() === to.toLowerCase()) return false;
    if (e2 && e2.toLowerCase() === to.toLowerCase()) p.email_2 = e1; // היה השני → עובר לראשון
    else if (e1) p.email_2 = e1; // הישן עובר לשני (והכל נשמר בהיסטוריה)
    p.email_1 = to;
    const { _row, ...cc } = ct;
    await saveContact(cc, p);
    dirtyTabs.add('Contacts'); dirtyTabs.add('Phones');
    return true;
  }
  function askReceipt(d, pending = Promise.resolve(), { manual = false } = {}) {
    const ct = d.contact_id ? contactById(d.contact_id) : null;
    const cur = ct ? emailOf(ct.contact_id) : '';
    const r0 = manual ? rcOf(d) : null;
    const dlg = dialog(`${manual ? L().rcT : L().rcAsk} — ${h(labelOf(d))} · ${money(amt(d))}`, `<form data-rcf novalidate>
      ${r0 ? `<p class="small">${L().hasRc} <b>${h(r0.receipt_no)}</b> — ${Number(r0.amount) !== amt(d) ? L().otherAmt : L().resend}.</p>` : ''}
      <label class="tm-lab">${cur ? L().rcTo : L().noEmail}<input class="tm-in tm-email" name="to" type="email" dir="ltr" value="${h(cur)}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      ${ct ? '' : `<p class="muted small">${L().nameOnlyRc}</p>`}
      <div class="tm-hint" data-hint></div>
      <div class="tm-row"><button type="button" class="tm-b ghost" data-no>${manual ? L().closeB : L().rcNo}</button><span class="spacer"></span>
        <button type="submit" class="tm-go sm">${cur ? L().rcYes : L().saveSend}</button></div></form>`);
    const inp = $('[name=to]', dlg); const hint = $('[data-hint]', dlg); const go = $('[type=submit]', dlg);
    const goTxt = go.textContent;
    let warned = '';
    if (!cur) setTimeout(() => inp.focus(), 50);
    inp.addEventListener('input', () => { hint.innerHTML = ''; go.textContent = goTxt; warned = ''; });
    const no = () => { if (manual || confirm(L().sureNo)) { dlg.close(); renewMaybe(); } };
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); no(); }); // Esc — גם הוא צריך אישור
    $('[data-no]', dlg).onclick = no;
    dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-fix]'); if (b) { inp.value = b.dataset.fix; hint.innerHTML = ''; go.textContent = goTxt; warned = ''; } });
    $('form', dlg).onsubmit = (e) => {
      e.preventDefault();
      const to = inp.value.trim();
      if (!EMAIL_RE.test(to)) { hint.innerHTML = `<p class="tm-err">${L().badEmail}</p>`; inp.focus(); return; }
      const fx = typoFix(to);
      if (fx && warned !== to) {
        warned = to;
        hint.innerHTML = `<p class="tm-warn">${L().didYouMean} <b dir="ltr">${h(fx)}</b> <button type="button" class="tm-b sm" data-fix="${h(fx)}">${L().fixIt}</button></p>`;
        go.textContent = L().sendAnyway; return;
      }
      dlg.close(); renewMaybe();
      (async () => {
        try {
          if (ct && await updateEmail(ct, to)) toast(`${L().emailUpd} ${nameOf(ct)}: ${to}`);
          let pv;
          try { pv = await pending; } catch (pe) { if (!pe?.silent) toast(L().rcOffline, 'error'); return; } // לא נשמר (או החיוב נדחה) — אין קבלה עכשיו
          const did = (pv && pv.id) || d.donation_id;
          const dd = byId(did) || { ...((pv && pv.d) || d), donation_id: did };
          const m = await import('./receipts.js');
          const r = await m.emailDonationReceipt(dd, to);
          toast(`📧 ${L().rcWord} ${r.no} ${L().rcSent} ${to}`);
          refresh().catch(() => {}).finally(() => { if (st.tab === 'list') drawBody(); });
        } catch (x) { toast(`❌ ${errMsg(x)}`, 'error'); }
      })();
    };
  }

  // ---------- 💳 כרטיס בתוך עמודה 3 (שדות Sola נטענים פעם אחת ונשארים) ----------
  const IF_STY = { border: '1px solid #d9cfbd', 'border-radius': '10px', padding: '8px 10px', 'font-size': '18px', width: '100%', 'box-sizing': 'border-box', height: '42px' };
  const cardNames = (x) => {
    const ct = x.who;
    return { first: ct ? (ct.first_name_en || ct.first_name_he || '') : String(x.name).split(' ')[0], last: ct ? (ct.last_name_en || ct.last_name_he || '') : String(x.name).split(' ').slice(1).join(' ') };
  };
  const cardMsg = (code, extra = '') => { const m = card.box && $('[data-cmsg]', card.box); if (m) m.textContent = code ? (L()[`e_${code}`] || L().e_gateway) + (extra ? ` (${extra})` : '') : ''; };
  const redrawGo = () => { const g = $('[data-c3b]', bodyEl); if (g) g.innerHTML = c3bHtml(); };
  function cardSetup(cb) {
    if (card.box === cb) return;
    card.box = cb; card.ready = false;
    const ifr = (id, ph) => `<iframe class="tm-if" data-ifields-id="${id}" data-ifields-placeholder="${ph}" src="about:blank" title="${id}"></iframe>`;
    cb.innerHTML = `<label>${L().cardNo}${ifr('card-number', '•••• •••• •••• ••••')}</label>
      <div class="tm-g3"><label>${L().exp}<input class="tm-in" data-cexp inputmode="numeric" dir="ltr" placeholder="MM/YY" maxlength="5" autocomplete="off"></label>
        <label>CVV${ifr('cvv', 'CVV')}</label>
        <label>${L().zip}<input class="tm-in" data-czip inputmode="numeric" dir="ltr" maxlength="10" autocomplete="off"></label></div>
      <input type="hidden" data-ifields-id="card-number-token"><input type="hidden" data-ifields-id="cvv-token">
      <label data-ifields-id="card-data-error" class="tm-err"></label>
      <p class="tm-err" data-cmsg>${L().cardLoading}</p>`;
    const ex = $('[data-cexp]', cb);
    ex.addEventListener('input', () => { const v = ex.value.replace(/\D/g, '').slice(0, 4); ex.value = v.length > 2 ? `${v.slice(0, 2)}/${v.slice(2)}` : v; });
    (async () => {
      try {
        if (!navigator.onLine) throw new Error('offline');
        await ifReady();
        if (card.box !== cb) return;
        await Promise.all([...cb.querySelectorAll('.tm-if')].map((fr) => new Promise((ok) => { fr.addEventListener('load', ok, { once: true }); setTimeout(ok, 8000); fr.src = `https://cdn.cardknox.com/ifields/${IF_VER}/ifield.htm`; })));
        if (card.box !== cb) return;
        window.setAccount(IF_KEY, 'KhalUngvar', '1.0');
        window.setIfieldStyle?.('card-number', IF_STY); window.setIfieldStyle?.('cvv', IF_STY);
        window.enableAutoFormatting?.(' ');
        card.ready = true; cardMsg(''); redrawGo();
      } catch (e) { cardMsg(String(e?.message || e)); }
    })();
  }
  const cardClear = () => {
    try { window.clearIfield?.('card-number'); window.clearIfield?.('cvv'); } catch { /* */ }
    if (card.box) { $('[data-cexp]', card.box).value = ''; $('[data-czip]', card.box).value = ''; }
  };
  function chargeInline(x0) {
    let x = x0;
    const cb = card.box; if (!cb || !card.ready) return;
    if (!navigator.onLine) { cardMsg('offline'); return; }
    const exp = $('[data-cexp]', cb).value.replace(/\D/g, '');
    if (!/^(0[1-9]|1[0-2])\d{2}$/.test(exp)) { cardMsg('bad-exp'); $('[data-cexp]', cb).focus(); return; }
    if (typeof window.getTokens !== 'function') { cardMsg('gateway'); return; }
    st.busy = true; cardMsg(''); redrawGo();
    let done = null; // ⚡ חלון הקבלה נפתח בזמן החיוב — והקבלה יוצאת רק אם החיוב עבר
    const fail = (code, extra) => {
      st.busy = false; redrawGo(); cardMsg(code, extra);
      if (done) { toast(`❌ ${L()[`e_${code}`] || L().e_gateway}${extra ? ` (${extra})` : ''}`, 'error'); done.no(Object.assign(new Error(code), { silent: true })); done = null; }
    };
    const { first, last } = cardNames(x);
    window.getTokens(async () => {
      const cn = $('[data-ifields-id="card-number-token"]', cb).value; const cv = $('[data-ifields-id="cvv-token"]', cb).value;
      if (!cn || !cv) { fail('need-card'); return; }
      const charged = new Promise((ok, no) => { done = { ok, no }; });
      charged.catch(() => {});
      askReceipt({ ...x.d, donation_id: '' }, charged);
      let r;
      const inst = st.inst > 1 ? st.inst : 0;
      try { r = await guard({ action: 'tmCard', op: 'charge', tok: x.tok, d: x.d, inst, email: x.who ? emailOf(x.who.contact_id) : '', card: cn, cvv: cv, exp, zip: $('[data-czip]', cb).value.trim(), first, last }); }
      catch { fail('gateway'); return; }
      if (r.error) { fail(r.error, r.error === 'declined' ? r.msg : ''); return; }
      if (r.inst) { x = { ...x, a: r.amount, d: { ...x.d, amount_usd: r.amount } }; } // הקבלה עכשיו — רק על התשלום הראשון
      toast(`${L().cardOk} ${money(x.a)} ···· ${r.last4 || ''} — ${x.name}`);
      if (r.inst) setTimeout(() => toast(r.inst.schedErr ? `${L().instErr}${r.inst.msg ? ` (${r.inst.msg})` : ''}` : `${L().instOk}: ${r.inst.n - 1} × ${money(r.inst.per)}`, r.inst.schedErr ? 'error' : ''), 1500);
      let id = r.donation_id;
      if (!id) {
        try { id = await saveDonation({ ...x.d, payment_method: CARD, card_last4: r.last4 || '', payment_note: [x.d.payment_note, `Sola ${r.ref || ''}`].filter(Boolean).join(' · ') }); }
        catch (e2) { toast(`⚠ ${L().cardOk} (Sola ${r.ref}) — ${errMsg(e2)}`, 'error'); }
      }
      cardClear(); resetForm(); st.busy = false; drawAll();
      if (id && x.deds && x.deds.length) saveYz(x.d.contact_id, x.deds);
      if (id) {
        refresh().catch(() => {}).finally(() => { drawHead(); if (st.tab !== 'new') drawBody(); });
        if (done) { done.ok({ id, d: { ...x.d, payment_method: CARD, card_last4: r.last4 || '' } }); done = null; }
      } else if (done) { done.no(Object.assign(new Error('save'), { silent: true })); done = null; }
    }, () => fail('need-card'), 30000);
  }
  /** נסלק כבר במכשיר אחר — רק לרשום (4 ספרות אחרונות) */
  function openOther() {
    const x = buildDon(); if (!x) return;
    const dlg = dialog(`${L().otherDev} — ${h(x.name)} · ${money(x.a)}`, `<form class="tm-eform" novalidate>
      <label>${L().last4}<input class="tm-in" name="l4" maxlength="4" inputmode="numeric" dir="ltr" style="max-width:180px"></label>
      <div class="tm-row"><button type="button" class="tm-b ghost" data-close>${L().closeB}</button><span class="spacer"></span><button type="submit" class="tm-go sm">${L().justRec}</button></div></form>`);
    const l4 = $('[name=l4]', dlg);
    l4.addEventListener('input', () => { l4.value = l4.value.replace(/\D/g, '').slice(0, 4); });
    $('[data-close]', dlg).onclick = () => dlg.close();
    let saving = false; // 🔒 לחיצה אחת בלבד — בלי זה לחיצה כפולה רשמה את התרומה כמה פעמים
    $('form', dlg).onsubmit = async (e) => {
      e.preventDefault();
      if (saving) return;
      saving = true;
      const btn = $('[type=submit]', dlg); const lbl = btn.textContent; btn.disabled = true; btn.textContent = '…';
      try {
        const id = await saveDonation({ ...x.d, payment_method: CARD, card_last4: l4.value.trim() });
        dlg.close(); cardClear(); resetForm(); drawAll(); toast(`✅ ${L().recorded} ${money(x.a)} — ${x.name}`);
        if (x.deds && x.deds.length) saveYz(x.d.contact_id, x.deds);
        afterPaid(id, x);
      } catch (x2) { saving = false; btn.disabled = false; btn.textContent = lbl; toast(`❌ ${errMsg(x2)}`, 'error'); }
    };
  }

  // ---------- 📷 צילום: צ'ק / שובר (ברקוד) ----------
  const pickPhoto = () => new Promise((ok) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', 'environment');
    i.onchange = () => ok(i.files?.[0] || null);
    i.click();
  });
  async function shrink(file, max = 1800) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    return { b64: cv.toDataURL('image/jpeg', 0.85).split(',')[1], bmp };
  }
  async function photo(kind) {
    const file = await pickPhoto(); if (!file) return;
    if (!navigator.onLine) { toast(L().e_offline, 'error'); return; }
    st.reading = true; drawBody();
    try {
      const { b64, bmp } = await shrink(file);
      if (kind === 'voucher' && 'BarcodeDetector' in window) { // ברקוד — מיד, בטאבלט עצמו
        try { const bc = await new window.BarcodeDetector().detect(bmp); if (bc[0]?.rawValue) { st.fundNo = bc[0].rawValue; drawBody(); } } catch { /* */ }
      }
      const r = await guard({ action: 'tmCard', op: kind, img: b64, campaign: c.name });
      if (r.error) throw new Error(r.error);
      const D = r.data || {};
      if (r.file) st.img = r.file;
      const am = Number(D.amount) || 0;
      if (am > 0 && !Number(st.amt)) { st.amt = String(Math.round(am * 100) / 100); st.tier = ''; }
      if (kind === 'check') { if (D.check_number) st.check = String(D.check_number).replace(/[^\dA-Za-z-]/g, ''); }
      else {
        if (!st.fundNo && D.number) st.fundNo = String(D.number).trim();
        const f = FUNDS.find((x) => x !== 'אחר' && norm(D.fund).replace(/\s/g, '').includes(norm(x).replace(/\s/g, ''))) || (/achisomoch|אחיסמך/i.test(String(D.fund)) ? 'AK' : '');
        if (f) st.fund = f; else if (D.fund && !st.fund) { st.fund = 'אחר'; st.note = [st.note, String(D.fund)].filter(Boolean).join(' · '); }
      }
      if (!st.who && !st.ext && D.name) st.q = String(D.name).replace(/\s+(or|and|&)\s+.*$/i, '').trim();
      toast(D.error ? L().readFail : L().readOk);
    } catch (e) { toast(`${L().readFail} (${errMsg(e)})`, 'error'); }
    st.reading = false; drawBody();
  }

  // ---------- 💳 חיוב כרטיס (Sola iFields — מספר הכרטיס לא עובר דרכנו) ----------
  function openCard(x) {
    const ifr = (id, ph) => `<iframe class="tm-if" data-ifields-id="${id}" data-ifields-placeholder="${ph}" src="about:blank" title="${id}"></iframe>`;
    const dlg = dialog(`${L().cardT} — ${h(x.name)} · ${money(x.a)}`, `<form class="tm-eform" novalidate>
      <label>${L().cardNo}${ifr('card-number', '•••• •••• •••• ••••')}</label>
      <div class="tm-g3"><label>${L().exp}<input class="tm-in" name="exp" inputmode="numeric" dir="ltr" placeholder="MM/YY" maxlength="5" autocomplete="off"></label>
        <label>CVV${ifr('cvv', 'CVV')}</label>
        <label>${L().zip}<input class="tm-in" name="zip" inputmode="numeric" dir="ltr" maxlength="10" autocomplete="off"></label></div>
      <input type="hidden" data-ifields-id="card-number-token" name="xCardNum"><input type="hidden" data-ifields-id="cvv-token" name="xCVV">
      <label data-ifields-id="card-data-error" class="tm-err"></label>
      <p class="tm-err" data-msg>${L().cardLoading}</p>
      <details class="tm-other"><summary>${L().otherDev}</summary><div class="tm-row"><input class="tm-in" name="l4" maxlength="4" inputmode="numeric" placeholder="${L().last4}" dir="ltr" style="max-width:160px">
        <button type="button" class="tm-b ghost" data-manual>${L().justRec}</button></div></details>
      <div class="tm-row"><button type="button" class="tm-b ghost" data-close>${L().closeB}</button><span class="spacer"></span>
        <button type="submit" class="tm-go sm" disabled>${L().charge} ${money(x.a)}</button></div></form>`);
    const f = $('form', dlg); const msg = $('[data-msg]', dlg); const go = $('[type=submit]', dlg);
    const fExp = $('[name=exp]', f); const fL4 = $('[name=l4]', f); const fZip = $('[name=zip]', f);
    let busy = false;
    const say = (code, extra = '') => { msg.textContent = (L()[`e_${code}`] || L().e_gateway) + (extra ? ` (${extra})` : ''); };
    dlg.addEventListener('cancel', (e) => { if (busy) e.preventDefault(); });
    $('[data-close]', dlg).onclick = () => { if (!busy) dlg.close(); };
    fExp.addEventListener('input', () => { const v = fExp.value.replace(/\D/g, '').slice(0, 4); fExp.value = v.length > 2 ? `${v.slice(0, 2)}/${v.slice(2)}` : v; });
    fL4.addEventListener('input', () => { fL4.value = fL4.value.replace(/\D/g, '').slice(0, 4); });
    const done = (id) => {
      busy = false; dlg.close(); if (!x.pay) resetForm(); drawAll();
      if (id) afterPaid(id, x);
    };
    // תרומה חדשה → שורה חדשה; תשלום על הבטחה → מעדכנים את ההבטחה
    const saveAs = (extra) => (x.pay
      ? saveDonation({ ...x.d, is_paid: true, paid_date: todayIso(), payment_method: CARD, ...extra })
      : saveDonation({ ...x.d, payment_method: CARD, ...extra }));
    // נסלק כבר במכשיר אחר (Donary וכו') — רק לרשום
    $('[data-manual]', dlg).onclick = async () => {
      if (busy) return; busy = true;
      try { const id = await saveAs({ card_last4: fL4.value.trim() }); toast(`✅ ${L().recorded} ${money(x.a)} — ${x.name}`); done(id); }
      catch (e) { busy = false; msg.textContent = `❌ ${errMsg(e)}`; }
    };
    (async () => {
      try {
        if (!navigator.onLine) throw new Error('offline');
        await ifReady();
        await Promise.all([...dlg.querySelectorAll('.tm-if')].map((fr) => new Promise((ok) => { fr.addEventListener('load', ok, { once: true }); setTimeout(ok, 8000); fr.src = `https://cdn.cardknox.com/ifields/${IF_VER}/ifield.htm`; })));
        window.setAccount(IF_KEY, 'KhalUngvar', '1.0');
        const sty = { border: '1px solid #d9cfbd', 'border-radius': '10px', padding: '10px 12px', 'font-size': '18px', width: '100%', 'box-sizing': 'border-box', height: '44px' };
        window.setIfieldStyle?.('card-number', sty); window.setIfieldStyle?.('cvv', sty);
        window.enableAutoFormatting?.(' ');
        msg.textContent = ''; go.disabled = false;
      } catch (e) { say(String(e?.message || e)); }
    })();
    f.onsubmit = (e) => {
      e.preventDefault();
      if (busy) return;
      if (!navigator.onLine) { say('offline'); return; }
      const exp = fExp.value.replace(/\D/g, '');
      if (!/^(0[1-9]|1[0-2])\d{2}$/.test(exp)) { say('bad-exp'); fExp.focus(); return; }
      if (typeof window.getTokens !== 'function') { say('gateway'); return; }
      busy = true; go.disabled = true; go.textContent = L().charging; msg.textContent = '';
      const fail = (code, extra) => { busy = false; go.disabled = false; go.textContent = `${L().charge} ${money(x.a)}`; say(code, extra); };
      const ct = x.who;
      const first = ct ? (ct.first_name_en || ct.first_name_he || '') : String(x.name).split(' ')[0];
      const last = ct ? (ct.last_name_en || ct.last_name_he || '') : String(x.name).split(' ').slice(1).join(' ');
      window.getTokens(async () => {
        const card = $('[data-ifields-id="card-number-token"]', f).value; const cvv = $('[data-ifields-id="cvv-token"]', f).value;
        if (!card || !cvv) { fail('need-card'); return; }
        let r;
        try { r = await guard({ action: 'tmCard', op: 'charge', tok: x.tok, d: x.d, norec: !!x.pay, card, cvv, exp, zip: fZip.value.trim(), first, last }); }
        catch { fail('gateway'); return; }
        if (r.error) { fail(r.error, r.error === 'declined' ? r.msg : ''); return; }
        toast(`${L().cardOk} ${money(x.a)} ···· ${r.last4 || ''} — ${x.name}`);
        let id = r.donation_id;
        if (!id) { // חויב, אבל לא נרשם בשרת (הבטחה, או תקלה ברישום) — רושמים מכאן
          try { id = await saveAs({ card_last4: r.last4 || '', payment_note: [x.d.payment_note, `Sola ${r.ref || ''}`].filter(Boolean).join(' · ') }); }
          catch (e2) { toast(`⚠ ${L().cardOk} (Sola ${r.ref}) — ${errMsg(e2)}`, 'error'); }
        }
        done(id);
      }, () => fail('need-card'), 30000);
    };
  }

  function dialog(title, inner) {
    const dlg = document.createElement('dialog');
    dlg.className = 'tm-dlg'; dlg.dir = LANG === 'en' ? 'ltr' : 'rtl';
    dlg.innerHTML = `<h3>${title}</h3>${inner}`;
    el.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    return dlg;
  }
  const byId = (id) => state.donations.find((x) => String(x.donation_id) === String(id));

  function openEdit(d) {
    const ds = dispOf(d);
    const dlg = dialog(`${L().editT} — ${h(labelOf(d))}`, `<form class="tm-eform">
      <label>${L().amountUsd}<input class="tm-in" name="amount" type="number" min="0" step="0.01" value="${h(amt(d))}"></label>
      <label>${L().method}<select class="tm-in" name="method">${[...methods, PLEDGE].map((m) => `<option value="${h(m)}"${(isTrue(d.is_paid) ? d.payment_method : PLEDGE) === m ? ' selected' : ''}>${h(mLabel(m))}</option>`).join('')}</select></label>
      <label>${L().checkNo}<input class="tm-in" name="check" value="${h(d.check_number || '')}" inputmode="numeric"></label>
      <label>${L().note}<input class="tm-in" name="note" value="${h(d.payment_note || '')}"></label>
      <label>${L().onScreen}<select class="tm-in" name="disp">${DISP.map((k) => `<option value="${k}"${ds.mode === k ? ' selected' : ''}>${h(dName(k))}</option>`).join('')}</select></label>
      <label>${L().shownName}<input class="tm-in" name="dname" value="${h(ds.name)}"></label>
      <p class="muted small">${L().histNote}</p>
      <div class="tm-row"><button type="button" class="tm-b danger" data-del>${L().cancelDon}</button><span class="spacer"></span>
        <button type="button" class="tm-b ghost" data-close>${L().closeB}</button><button type="submit" class="tm-b">${L().save}</button></div></form>`);
    $('[data-close]', dlg).onclick = () => dlg.close();
    $('[data-del]', dlg).onclick = async () => {
      if (!confirm(`${L().cancelQ} ${labelOf(d)} — ${money(amt(d))}?`)) return;
      try {
        if (state.isAdmin) await deleteDonation(d);
        else { const { _row, ...rest } = d; await saveDonation({ ...rest, amount_usd: 0, event_note: `${d.event_note || ''} · בוטל במסוף (${amt(d)})`.trim() }); }
        dlg.close(); await refresh(); drawAll(); toast(L().canceled);
      } catch (e) { toast(`❌ ${errMsg(e)}`, 'error'); }
    };
    $('form', dlg).onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target.elements;
      const pledge = f.method.value === PLEDGE;
      const { _row, ...rest } = d;
      const nd = { ...rest, amount_usd: Number(f.amount.value) || 0, is_paid: !pledge, payment_method: pledge ? '' : f.method.value,
        paid_date: pledge ? '' : (d.paid_date || todayIso()), check_number: f.check.value.trim(), payment_note: f.note.value.trim(),
        event_note: withDisp(d.event_note, f.disp.value, f.dname.value) };
      try { await saveDonation(nd); dlg.close(); await refresh(); drawAll(); toast(L().saved); } catch (x) { toast(`❌ ${errMsg(x)}`, 'error'); }
    };
  }
  function openPay(d) {
    const dlg = dialog(`${L().payT} — ${h(labelOf(d))} · ${money(amt(d))}`, `<div class="tm-meth">${methods.map((m) => `<button type="button" data-pm="${h(m)}">${h(mLabel(m))}</button>`).join('')}</div>
      <input class="tm-in" data-pchk placeholder="${L().checkIf}" inputmode="numeric">
      <div class="tm-row"><span class="spacer"></span><button type="button" class="tm-b ghost" data-close>${L().closeB}</button></div>`);
    $('[data-close]', dlg).onclick = () => dlg.close();
    dlg.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-pm]'); if (!b) return;
      const { _row, ...rest } = d;
      if (b.dataset.pm === CARD) { // כרטיס: לחייב עכשיו (או "נסלק במכשיר אחר")
        dlg.close();
        openCard({ d: rest, a: amt(d), tok: `p${d.donation_id}${Math.random().toString(36).slice(2, 7)}`, name: labelOf(d), who: d.contact_id ? contactById(d.contact_id) : null, pay: true });
        return;
      }
      try {
        const nd = { ...rest, is_paid: true, paid_date: todayIso(), payment_method: b.dataset.pm, check_number: $('[data-pchk]', dlg).value.trim() || d.check_number || '' };
        await saveDonation(nd);
        dlg.close(); toast(`${L().paidOk} — ${labelOf(d)}`);
        afterPaid(d.donation_id, { d: nd });
      } catch (x) { toast(`❌ ${errMsg(x)}`, 'error'); }
    });
  }
  function openReceipt(d) {
    if (!isTrue(d.is_paid)) { toast(L().noRcPledge, 'error'); return; }
    askReceipt(d, Promise.resolve(), { manual: true });
  }

  // ---------- אירועים ----------
  el.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-q]')) { st.q = t.value; drawBody(); }
    else if (t.matches('[data-lq]')) { st.lq = t.value; drawBody(); }
    else if (t.matches('[data-chk]')) st.check = t.value;
    else if (t.matches('[data-fno]')) st.fundNo = t.value;
    else if (t.matches('[data-note]')) st.note = t.value;
    else if (t.matches('[data-dname]')) st.dispName = t.value;
    else if (t.matches('[data-inst]')) { st.inst = Number(t.value) > 1 ? Number(t.value) : 0; redrawGo(); }
  });
  el.addEventListener('submit', async (e) => {
    if (!e.target.matches('[data-cform]')) return;
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    if (!String(f.first_name_he || f.first_name_en || '').trim() || !String(f.last_name_he || f.last_name_en || '').trim()) { toast(L().needName, 'error'); return; }
    const { mobile, email_1, ...ct } = f;
    const em = String(email_1 || '').trim();
    if (em && !EMAIL_RE.test(em)) { toast(L().badEmail, 'error'); e.target.elements.namedItem('email_1').focus(); return; }
    if (em && typoFix(em) && confirm(`${L().didYouMean} ${typoFix(em)} ?\n\n${L().fixIt} → OK`)) e.target.elements.namedItem('email_1').value = typoFix(em);
    const btn = $('[type=submit]', e.target); btn.disabled = true; btn.textContent = L().saving;
    try {
      const em2 = e.target.elements.namedItem('email_1').value.trim();
      const eid = e.target.dataset.edit;
      if (eid) {
        // ✏ עריכת איש קשר קיים — רק השדות שבטופס משתנים; הקודם נשמר בהיסטוריה
        const { _row, ...base } = contactById(eid) || {};
        const p0 = { ...(state.phones.get(String(eid)) || {}) }; delete p0._row;
        p0.mobile = mobile || '';
        const e1 = String(p0.email_1 || '').trim();
        if (em2.toLowerCase() !== e1.toLowerCase()) { if (e1 && em2) p0.email_2 = e1; p0.email_1 = em2; }
        await saveContact({ ...base, ...ct, contact_id: base.contact_id || eid }, p0);
        dirtyTabs.add('Contacts'); dirtyTabs.add('Phones');
        await loadAll();
        st.who = contactById(eid) || st.who; st.editId = ''; st.tab = 'new';
        drawAll(); toast(L().contactUpd); return;
      }
      // 🔎 כפילות: אותו טלפון / אימייל / שם — להציע לבחור את הקיים במקום להוסיף כפול
      const dg = (v) => String(v || '').replace(/\D/g, '').slice(-10);
      const nm = (a2, b2) => `${String(a2 || '').trim()} ${String(b2 || '').trim()}`.trim().toLowerCase();
      const pm = dg(mobile); const lem = em2.toLowerCase();
      const nHe = nm(ct.first_name_he, ct.last_name_he); const nEn = nm(ct.first_name_en, ct.last_name_en);
      const dup = state.contacts.find((cc) => {
        const pp = state.phones.get(String(cc.contact_id)) || {};
        return (pm.length >= 7 && [pp.mobile, pp.home_phone].some((v) => dg(v) === pm))
          || (lem && [pp.email_1, pp.email_2].some((v) => String(v || '').trim().toLowerCase() === lem))
          || (nHe.includes(' ') && nm(cc.first_name_he, cc.last_name_he) === nHe)
          || (nEn.includes(' ') && nm(cc.first_name_en, cc.last_name_en) === nEn);
      });
      if (dup && confirm(`${L().dupQ}\n\n${nameOf(dup)}\n\n${L().dupUse}`)) {
        resetForm(); st.who = dup; st.tab = 'new'; drawAll(); return;
      }
      // 🏷 סימון "נוסף מהמסוף" — כדי למצוא אחר כך במחשב את כל מי שנוסף כאן (ולהשלים פרטים)
      const id = await saveContact({ ...ct, is_alive: true, community_tags: 'נוסף מהמסוף' }, { mobile: mobile || '', email_1: em2 });
      dirtyTabs.add('Contacts'); dirtyTabs.add('Phones');
      // גם לרשימת התפוצה של הקמפיין (בלי תגית)
      try {
        const nm = [ct.title_he, ct.first_name_he, ct.last_name_he].filter(Boolean).join(' ').trim() || [ct.title_en, ct.first_name_en, ct.last_name_en].filter(Boolean).join(' ').trim();
        const row = await addInvite(c.name, { contact_id: id, name: nm, phone: mobile || '', email: em2 });
        if (row && !inv.some((r) => String(r.contact_id) === String(id))) inv.push(row);
      } catch { /* לא לעצור את התרומה */ }
      await loadAll();
      resetForm(); st.who = contactById(id) || null; st.tab = 'new';
      drawAll(); toast(L().contactSaved);
    } catch (x) { btn.disabled = false; btn.textContent = L().saveGo; toast(`❌ ${errMsg(x)}`, 'error'); }
  });
  el.addEventListener('click', (e) => {
    // 🔑 כל נגיעה במסוף (לא בתוך חלון) כשנשארו פחות מ־10 דקות לכניסה — מחדשים, כדי שהכניסה לא תפוג באמצע היום
    if (tokenLeft() <= NEAR && !e.target.closest('dialog')) renewMaybe();
    if (e.target.matches?.('[data-q]')) { renewMaybe(); return; } // לחיצה על החיפוש = תחילת תורם חדש
    const b = e.target.closest('button'); if (!b || b.closest('dialog')) return;
    const D = b.dataset;
    if (D.renew !== undefined) { renewMaybe(true); return; }
    if (D.pair !== undefined) { // 🔐 חיבור קבוע של הטאבלט (מנהל, פעם אחת)
      if (!confirm(L().pairQ)) return;
      b.disabled = true;
      guard({ action: 'devRegister', name: `טאבלט · ${c.name}`, campaign: c.name })
        .then((r) => { if (!r.key) throw new Error(r.error || 'error'); setDevice({ key: r.key, as: r.as, name: c.name }); toast(L().paired); setTimeout(() => location.reload(), 1500); })
        .catch((x) => { b.disabled = false; toast(`❌ ${errMsg(x)}`, 'error'); });
      return;
    }
    if (D.reload !== undefined) { // ⟳ רענון הנתונים בלבד — מה שמוקלד בטופס נשאר
      if (!authOk()) { renewMaybe(true); return; }
      b.disabled = true; b.classList.add('spin');
      (qGet().length ? flush() : refresh())
        .then(() => { drawHead(); if (st.tab !== 'new' && st.tab !== 'contact') drawBody(); if (qGet().length && lastErr) toast(`⚠ ${lastErr}`, 'error'); else toast(L().rlDone); })
        .catch(() => { online = false; drawHead(); toast(L().offline, 'error'); })
        .finally(() => { b.disabled = false; b.classList.remove('spin'); });
      return;
    }
    if (D.exit !== undefined) { close(); return; }
    if (D.lang) { setLangT(D.lang); bodyEl.innerHTML = ''; drawAll(); return; }
    if (D.sort) {
      const cur = sortOf(st.tab);
      SORT[st.tab] = cur.k === D.sort ? { k: D.sort, dir: -cur.dir } : { k: D.sort, dir: D.sort === 'name' ? 1 : -1 };
      try { localStorage.setItem(SK, JSON.stringify(SORT)); } catch { /* */ }
      drawBody(); return;
    }
    if (D.editc !== undefined && st.who) { st.editId = String(st.who.contact_id); st.tab = 'contact'; drawNav(); drawBody(); return; }
    if (D.tab) { renewMaybe(); st.editId = ''; st.tab = D.tab; st.lq = ''; drawNav(); drawBody(); if (D.tab === 'new') $('[data-q]', bodyEl)?.focus(); return; }
    if (D.id) { st.who = contactById(D.id); st.ext = ''; drawBody(); return; }
    if (D.clear !== undefined) { st.who = null; st.ext = ''; st.q = ''; drawBody(); $('[data-q]', bodyEl)?.focus(); return; }
    if (D.ext !== undefined) { st.ext = st.q.trim(); st.who = null; drawBody(); return; }
    if (D.same) { st.amt = String(Number(D.same)); st.tier = ''; drawBody(); return; }
    if (D.qa) { st.amt = D.qa; st.tier = ''; drawBody(); return; }
    if (D.tier) { const x = tiers.find((y) => y.id === D.tier); st.tier = st.tier === D.tier ? '' : D.tier; if (st.tier && x?.suggested) st.amt = String(x.suggested); drawBody(); return; }
    if (D.k) {
      const k = D.k; let v = st.amt;
      if (k === '⌫') v = v.slice(0, -1);
      else if (k === '.') { if (!v.includes('.')) v = `${v || '0'}.`; }
      else if (v.includes('.')) { if (v.split('.')[1].length < 2) v += k; }
      else if (v.replace(/^0+/, '').length < 6) v = (v + k).replace(/^0+(?=\d)/, '');
      st.amt = v; st.tier = ''; drawBody(); return;
    }
    if (D.m) { st.method = D.m; drawBody(); return; }
    if (D.fund) { st.fund = st.fund === D.fund ? '' : D.fund; drawBody(); return; }
    if (D.dadd) { openDed(null, D.dadd, (x) => { st.deds.push(x); drawBody(); }); return; }
    if (D.dedit !== undefined) { openDed(st.deds[Number(D.dedit)], '', (x) => { st.deds[Number(D.dedit)] = x; drawBody(); }); return; }
    if (D.ddel !== undefined) { st.deds.splice(Number(D.ddel), 1); drawBody(); return; }
    if (D.ded) { const d = byId(D.ded); if (d) openDedsFor(d); return; }
    if (D.photo) { if (!st.reading) photo(D.photo); return; }
    if (D.cardother !== undefined) { openOther(); return; }
    if (D.disp) { st.disp = D.disp; drawBody(); if (D.disp === 'name') $('[data-dname]', bodyEl)?.focus(); return; }
    if (D.go !== undefined) { record(); return; }
    if (D.edit) { const d = byId(D.edit); if (d) openEdit(d); return; }
    if (D.rc) { const d = byId(D.rc); if (d) openReceipt(d); return; }
    if (D.pay) { const d = byId(D.pay); if (d) openPay(d); return; }
    if (D.stopinst) { // ⏹ לעצור את הוראת הקבע של התשלומים
      if (!confirm(L().stopQ)) return;
      b.disabled = true;
      guard({ action: 'tmCard', op: 'stop', plan: D.stopinst })
        .then(async (r) => { if (r.error) throw new Error(L()[`e_${r.error}`] || r.msg || r.error); toast(L().stopped); await refresh(); drawHead(); drawBody(); })
        .catch((x) => { b.disabled = false; toast(`❌ ${errMsg(x)}`, 'error'); });
      return;
    }
    if (D.give) { resetForm(); st.who = contactById(D.give); st.tab = 'new'; drawNav(); drawBody(); }
  });
  const onNet = () => { online = navigator.onLine; drawHead(); if (online) flush(); };
  window.addEventListener('online', onNet); window.addEventListener('offline', onNet);
  // כל חצי דקה: להעלות מה שממתין + לרענן (כדי ששני גבאים יראו אותו דבר)
  const timer = setInterval(async () => {
    if (!navigator.onLine) { online = false; drawHead(); return; }
    if (!authOk()) { drawHead(); return; } // בלי כניסה בתוקף לא מרעננים (אחרת Google ינסה לפתוח חלון בלי לחיצה)
    try { if (qGet().length) await flush(); else await refresh(); } catch { online = false; }
    drawHead();
    const typing = el.contains(document.activeElement) && document.activeElement.matches('input,select,textarea');
    if (st.tab !== 'new' && st.tab !== 'contact' && !typing && !el.querySelector('dialog[open]')) drawBody();
  }, 30000);
  function close() {
    clearInterval(timer);
    window.removeEventListener('online', onNet); window.removeEventListener('offline', onNet);
    document.body.classList.remove('tm-open');
    el.remove();
    ui?.refreshAll?.();
  }
  drawAll();
  $('[data-q]', bodyEl)?.focus();
  flush();
}

/** הקישור הקבוע למסוף של קמפיין (לטאבלט) */
export const terminalUrl = (name, lang = '') => `https://ungvar.org/login/?go=terminal&c=${encodeURIComponent(name)}${lang ? `&l=${lang}` : ''}`;
