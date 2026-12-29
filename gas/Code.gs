// השולח של "אזרחות עם אסף": התראות לתלמידים וקריאת כתבות לדף הניהול
const P = 'ezrachut-asaf', KEY = 'AIzaSyDg-siSxURUPLOwQLnnULoPqEF_0Mi8Vyo', ADMIN = 'o0iMbwwqrHhjrvRZRQaZuqvSQqZ2';
const DB = 'https://firestore.googleapis.com/v1/projects/' + P + '/databases/(default)/documents', TZ = 'Asia/Jerusalem';

function head_() { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': P }; }
function api_(url, method, body) {
  const o = { method: method || 'get', headers: head_(), muteHttpExceptions: true };
  if (body) { o.contentType = 'application/json'; o.payload = JSON.stringify(body); }
  const r = UrlFetchApp.fetch(url, o), c = r.getResponseCode();
  if (c === 404) return null;
  if (c > 299) throw new Error(c + ' ' + r.getContentText().slice(0, 400));
  return JSON.parse(r.getContentText() || '{}');
}
const val_ = v => v === undefined ? undefined : 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? +v.integerValue : 'timestampValue' in v ? v.timestampValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(val_) : null;
const row_ = d => { const o = { _n: d.name }; Object.keys(d.fields || {}).forEach(k => o[k] = val_(d.fields[k])); return o; };
function appDoc_(n) { const d = api_(DB + '/app/' + n); return d ? JSON.parse(d.fields.j.stringValue) : null; }
function devices_() {
  let l = [], t = '';
  do { const r = api_(DB + '/dev?pageSize=300' + (t ? '&pageToken=' + encodeURIComponent(t) : '')) || {}; l = l.concat((r.documents || []).map(row_)); t = r.nextPageToken; } while (t);
  return l;
}

// למי ההודעה מיועדת: לפי כיתה, או חברי הקבוצה "אזרחות פרטית" (g). מי שלא בכיתה רגילה רשום כ"יא"
const GR = 'פרטית', for_ = (d, cl) => cl.indexOf(d.cl) >= 0 || !!d.g && cl.indexOf(GR) >= 0;
const wide_ = (d, cl) => for_(d, cl) || d.cl === 'יא' && ['יא 6', 'יא 7', 'יא 9'].every(c => cl.indexOf(c) >= 0);

// 8:00 עד 20:00, ולא משישי ב-16:00 עד ראשון ב-8:00
function open_(d) {
  const h = +Utilities.formatDate(d, TZ, 'H'), w = +Utilities.formatDate(d, TZ, 'u');
  return h >= 8 && h < 20 && w !== 6 && !(w === 5 && h >= 16);
}

function push_(devs, m) {
  let ok = 0; const url = 'https://fcm.googleapis.com/v1/projects/' + P + '/messages:send';
  for (let i = 0; i < devs.length; i += 40) {
    const part = devs.slice(i, i + 40);
    const res = UrlFetchApp.fetchAll(part.map(d => ({ url: url, method: 'post', contentType: 'application/json', headers: head_(), muteHttpExceptions: true, payload: JSON.stringify({ message: { token: d.tk, data: { title: String(m.title || ''), body: String(m.body || '').slice(0, 300), url: String(m.url || '#inbox'), tag: String(m.tag || '') }, webpush: { headers: { Urgency: 'high', TTL: '43200' } } } }) })));
    res.forEach((r, j) => {
      const c = r.getResponseCode(), t = r.getContentText();
      if (c === 200) ok++;
      else if (c === 404 || /UNREGISTERED/.test(t)) api_('https://firestore.googleapis.com/v1/' + part[j]._n, 'delete');
      else console.warn(c + ' ' + t.slice(0, 300));
    });
  }
  return ok;
}

function send_() {
  if (!open_(new Date())) return { later: true };
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return { busy: true };
  try {
    const q = (api_(DB + ':runQuery', 'post', { structuredQuery: { from: [{ collectionId: 'out' }], where: { fieldFilter: { field: { fieldPath: 'done' }, op: 'EQUAL', value: { booleanValue: false } } } } }) || []).filter(x => x.document).map(x => row_(x.document));
    if (!q.length) return { sent: 0 };
    const devs = devices_(); let live = null, n = 0;
    q.forEach(m => {
      let to = [];
      if (Date.now() - new Date(m.at).getTime() < 72 * 36e5) {
        if (m.k === 'r') to = devs.filter(d => d.r && d._n.split('/').pop() === m.uid);
        else { live = live || (appDoc_('content') || {}).posts || []; if (live.some(p => p.id === m.ref)) to = devs.filter(d => d.m && wide_(d, m.cl)); }
      }
      // מסמנים לפני השליחה, כדי שתקלה באמצע לא תשלח פעמיים
      api_('https://firestore.googleapis.com/v1/' + m._n + '?updateMask.fieldPaths=done', 'patch', { fields: { done: { booleanValue: true } } });
      const k = push_(to, { title: m.title, body: m.body, url: m.url, tag: m.ref || m._n.split('/').pop() }); n += k;
      api_('https://firestore.googleapis.com/v1/' + m._n + '?updateMask.fieldPaths=n', 'patch', { fields: { n: { integerValue: String(k) } } });
    });
    return { sent: n };
  } finally { lock.releaseLock(); }
}

// יומיים לפני מבחן או הגשה של עבודה (due), ב-14:00. ביום שני: ביום שישי
function remind_() {
  const now = new Date(), day = Utilities.formatDate(now, TZ, 'yyyy-MM-dd'), pr = PropertiesService.getScriptProperties();
  if (+Utilities.formatDate(now, TZ, 'H') < 14 || !open_(now) || pr.getProperty('rem') === day) return;
  pr.setProperty('rem', day);
  const fri = Utilities.formatDate(now, TZ, 'u') === '5', diff = d => Math.round((new Date(d + 'T12:00:00Z') - new Date(day + 'T12:00:00Z')) / 864e5);
  const ex = (appDoc_('sched') || []).filter(x => diff(x.date) === 2 || fri && diff(x.date) === 3); if (!ex.length) return;
  const devs = devices_(), D = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  ex.forEach(x => { const on = 'ביום ' + D[new Date(x.date + 'T12:00:00Z').getUTCDay()], to = devs.filter(d => d.e && for_(d, x.cl));
    if (x.due) return push_(to, { title: 'הגשה ' + on + ': ' + x.title, body: 'העבודה המבוקרת.' + (x.time ? ' עד השעה ' + x.time + '.' : '') + ' כל הפרטים באפליקציה.', url: '#work', tag: 'du' + x.id });
    push_(to, { title: x.title + ' ' + on, body: (x.time ? 'בשעה ' + x.time + '. ' : '') + 'אפשר לתרגל באפליקציה.', url: '#practice', tag: 'ex' + x.id });
  });
}

function tick() { try { remind_(); } finally { send_(); } }

function read_(u) {
  if (!/^https?:\/\//i.test(u)) return { e: 'url' };
  const r = UrlFetchApp.fetch(u, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', 'Accept-Language': 'he-IL,he;q=0.9' } });
  if (r.getResponseCode() > 299) return { e: r.getResponseCode() };
  let h = r.getContentText(); const cs = /charset=["']?([\w-]+)/i.exec(h.slice(0, 3000)); if (cs && !/utf-?8/i.test(cs[1])) h = r.getContentText(cs[1]);
  return { h: h.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, '').slice(0, 400000) };
}

function doPost(e) {
  let r;
  try {
    const b = JSON.parse(e.postData.contents), who = JSON.parse(UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + KEY, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ idToken: String(b.t || '') }) }).getContentText());
    if (((who.users || [])[0] || {}).localId !== ADMIN) r = { e: 'auth' };
    else r = b.a === 'go' ? send_() : b.a === 'read' ? read_(String(b.u)) : { e: 'what' };
  } catch (x) { console.error(x); r = { e: String(x).slice(0, 200) }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

// להריץ פעם אחת: מבקש הרשאה, יוצר את הטיימר ובודק את החיבורים
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(15).create();
  console.log('content: ' + ((appDoc_('content') || {}).posts || []).length + ' posts, devices: ' + devices_().length);
  const r = UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + P + '/messages:send', { method: 'post', contentType: 'application/json', headers: head_(), muteHttpExceptions: true, payload: JSON.stringify({ validate_only: true, message: { topic: 'test', data: { a: 'b' } } }) });
  console.log('fcm: ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
}
