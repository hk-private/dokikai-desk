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

var SheetStore = {
  all: function (table) {
    var v = sheet_(table).getDataRange().getValues();
    var h = v[0] || [];
    return v.slice(1).map(function (r) { var o = {}; h.forEach(function (k, i) { o[k] = str_(r[i]); }); return o; });
  },
  insert: function (table, row) {
    sheet_(table).appendRow(TABLES[table].map(function (k) { return str_(row[k]); }));
  },
  update: function (table, id, patch) {
    var sh = sheet_(table), v = sh.getDataRange().getValues(), h = v[0];
    for (var i = 1; i < v.length; i++) {
      if (str_(v[i][0]) === str_(id)) {
        var row = h.map(function (k, j) { return k in patch ? str_(patch[k]) : str_(v[i][j]); });
        sh.getRange(i + 1, 1, 1, h.length).setValues([row]);
        return;
      }
    }
  },
  remove: function (table, pred) {
    var sh = sheet_(table), rows = this.all(table);
    for (var i = rows.length - 1; i >= 0; i--) if (pred(rows[i])) sh.deleteRow(i + 2);
  },
  config: function () {
    var v = sheet_('config').getDataRange().getValues(), c = {};
    v.slice(1).forEach(function (r) { var k = str_(r[0]); if (!k) return; try { c[k] = JSON.parse(str_(r[1])); } catch (e) { c[k] = str_(r[1]); } });
    return c;
  },
  lock: function (fn) {
    var l = LockService.getScriptLock(); l.waitLock(10000);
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

function onOpen() {
  SpreadsheetApp.getUi().createMenu('同期会デスク').addItem('最初の準備', 'setup').addItem('合言葉を登録', 'setKey').addToUi();
}
