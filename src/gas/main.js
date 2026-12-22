// Apps Script 専用部分（SpreadsheetApp・DriveApp に触れるのはここだけ）
var TABLES = {
  members: ['id', 'name', 'nameKey', 'pinHash', 'salt', 'tokens', 'failCount', 'lockUntil', 'now', 'area', 'bio', 'createdAt', 'updatedAt'],
  answers: ['id', 'memberId', 'skip', 'd1', 'd1when', 'd2', 'd2when', 'comment', 'final', 'finalAfter', 'updatedAt'],
  updates: ['id', 'memberId', 'cid', 'text', 'photoIds', 'createdAt'],
  talk: ['id', 'memberId', 'cid', 'kind', 'text', 'refMemberId', 'createdAt']
};
var DEFAULT_CONFIG = {
  title: '2027年 同期会',
  start: '17時スタートを考えています',
  dates: [{ id: 'd1', label: '2/13(土)' }, { id: 'd2', label: '2/20(土)' }],
  whenOptions: ['1月上旬', '1月中旬', '1月下旬', '2月上旬'],
  decided: '',
  keyHash: ''
};

function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}
function sheet_(name) { return ss_().getSheetByName(name); }
function str_(v) { return v == null ? '' : String(v); }

// 1回の操作の中では各シートを1回だけ読み、以後は手元の写しを使う（doPost の最初に reset）
var SheetStore = {
  cache: {},
  reset: function () { this.cache = {}; },
  load_: function (table) {
    if (!this.cache[table]) {
      var v = sheet_(table).getDataRange().getValues();
      var h = (v[0] || []).map(str_);
      this.cache[table] = { h: h, rows: v.slice(1).map(function (r) { var o = {}; h.forEach(function (k, i) { o[k] = str_(r[i]); }); return o; }) };
    }
    return this.cache[table];
  },
  all: function (table) {
    return this.load_(table).rows.map(function (r) { var o = {}; for (var k in r) o[k] = r[k]; return o; });
  },
  insert: function (table, row) {
    var c = this.load_(table), vals = TABLES[table].map(function (k) { return str_(row[k]); });
    sheet_(table).appendRow(vals);
    var o = {}; c.h.forEach(function (k, i) { o[k] = vals[TABLES[table].indexOf(k)] || ''; }); c.rows.push(o);
  },
  update: function (table, id, patch) {
    var c = this.load_(table);
    for (var i = 0; i < c.rows.length; i++) {
      if (str_(c.rows[i].id) === str_(id)) {
        var r = c.rows[i];
        for (var k in patch) if (c.h.indexOf(k) >= 0) r[k] = str_(patch[k]);
        sheet_(table).getRange(i + 2, 1, 1, c.h.length).setValues([c.h.map(function (k) { return r[k]; })]);
        return;
      }
    }
  },
  remove: function (table, pred) {
    var c = this.load_(table), sh = sheet_(table);
    for (var i = c.rows.length - 1; i >= 0; i--) if (pred(c.rows[i])) { sh.deleteRow(i + 2); c.rows.splice(i, 1); }
  },
  config: function () {
    if (!this.cache.__config) {
      var v = sheet_('config').getDataRange().getValues(), c = {};
      v.slice(1).forEach(function (r) { var k = str_(r[0]); if (!k) return; try { c[k] = JSON.parse(str_(r[1])); } catch (e) { c[k] = str_(r[1]); } });
      this.cache.__config = c;
    }
    return JSON.parse(JSON.stringify(this.cache.__config));
  },
  lock: function (fn) {
    var l = LockService.getScriptLock(); l.waitLock(10000);
    // 鍵を取る前に読んだのは config だけ。表の写しはここから作り直す
    var cfg = this.cache.__config; this.reset(); if (cfg) this.cache.__config = cfg;
    try { return fn(); } finally { l.releaseLock(); }
  }
};

function sha256hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

var ENV = {
  now: function () { return new Date(); },
  sha256hex: sha256hex_,
  randomToken: function () { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); },
  savePhoto: function (b64) {
    var folderId = PropertiesService.getScriptProperties().getProperty('PHOTO_FOLDER');
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', 'photo.jpg');
    var f = DriveApp.getFolderById(folderId).createFile(blob);
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return f.getId();
  },
  deletePhoto: function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { console.log('写真の削除に失敗: ' + id); } }
};

function doPost(e) {
  var r;
  SheetStore.reset();
  try { r = handle(JSON.parse(e.postData.contents), SheetStore, ENV); }
  catch (err) { console.log(err && err.stack); r = { ok: false, error: 'うまく保存できませんでした。もう一度お試しください' }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput('同期会デスクの受付です').setMimeType(ContentService.MimeType.TEXT);
}

// 最初に一度だけ実行する：シートと写真フォルダを作る
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', ss.getId());
  Object.keys(TABLES).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(TABLES[name]);
    sh.getRange(1, 1, 5000, TABLES[name].length).setNumberFormat('@');
    sh.setFrozenRows(1);
  });
  var cs = ss.getSheetByName('config') || ss.insertSheet('config');
  if (cs.getLastRow() === 0) {
    cs.getRange(1, 1, 200, 2).setNumberFormat('@');
    cs.appendRow(['key', 'value']);
    Object.keys(DEFAULT_CONFIG).forEach(function (k) { cs.appendRow([k, JSON.stringify(DEFAULT_CONFIG[k])]); });
  }
  if (!props.getProperty('PHOTO_FOLDER')) props.setProperty('PHOTO_FOLDER', DriveApp.createFolder('同期会デスク_写真').getId());
}

function setKeyHash_(hex) {
  var sh = sheet_('config'), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (str_(v[i][0]) === 'keyHash') { sh.getRange(i + 1, 2, 1, 1).setValues([[JSON.stringify(hex)]]); return; }
  sh.appendRow(['keyHash', JSON.stringify(hex)]);
}

// スプレッドシートのメニューから合言葉を登録する（合言葉そのものは保存しない）
function setKey() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('合言葉を入れてください（保存されるのは照合用の値だけです）');
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var t = r.getResponseText().trim();
  if (!t) return;
  setKeyHash_(sha256hex_(t));
  ui.alert('合言葉を登録しました');
}

// 幹事あてのまとめメール（毎朝7時。新しい動きがある日だけ送る）
function sendDigest() {
  var props = PropertiesService.getScriptProperties();
  var now = new Date().toISOString(), since = props.getProperty('LAST_DIGEST') || '1970-01-01T00:00:00.000Z';
  SheetStore.reset();
  var data = { config: SheetStore.config(), members: SheetStore.all('members'), answers: SheetStore.all('answers'), updates: SheetStore.all('updates'), talk: SheetStore.all('talk') };
  var d = buildDigest(data, since);
  if (d.changed) MailApp.sendEmail(Session.getEffectiveUser().getEmail(), d.subject, d.body);
  props.setProperty('LAST_DIGEST', now);
}

function setupDigest_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sendDigest') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendDigest').timeBased().everyDays(1).atHour(7).inTimezone('Asia/Tokyo').create();
  if (!PropertiesService.getScriptProperties().getProperty('LAST_DIGEST')) PropertiesService.getScriptProperties().setProperty('LAST_DIGEST', new Date().toISOString());
}

// スプレッドシートのメニューから実行する
function setupDigest() {
  setupDigest_();
  SpreadsheetApp.getUi().alert('毎朝7時ごろ、新しい動きがあった日だけ ' + Session.getEffectiveUser().getEmail() + ' にまとめメールを送ります');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('同期会デスク').addItem('最初の準備', 'setup').addItem('合言葉を登録', 'setKey').addItem('毎日のまとめメールを設定', 'setupDigest').addItem('まとめメールを今すぐ送る', 'sendDigest').addToUi();
}
