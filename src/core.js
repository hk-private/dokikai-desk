// 同期会デスク 共通処理（Apps Script と画面の両方で使う）
var LIMITS = { talk: 500, update: 2000, photos: 4, photoBytes: 1500000 };

function normalizeName(s) {
  return String(s == null ? '' : s).normalize('NFKC').replace(/\s+/g, '');
}

function validateName(s) {
  var n = normalizeName(s);
  if (!n) return '名前を入れてください';
  if (String(s).trim().length > 20) return '名前は20文字までです';
  return null;
}

function validatePin(s) {
  return /^\d{4}$/.test(String(s == null ? '' : s)) ? null : '暗証番号は4桁の数字です';
}

function validateText(s, max) {
  var t = String(s == null ? '' : s);
  if (!t.trim()) return '中身が空です';
  if (t.length > max) return max + '文字までです';
  return null;
}

function validateAnswer(a, config) {
  a = a || {};
  if (a.skip) return null;
  var whens = (config && config.whenOptions) || [];
  var ids = ['d1', 'd2'];
  for (var i = 0; i < ids.length; i++) {
    var v = Number(a[ids[i]]);
    if (!(v >= 1 && v <= 4 && Math.floor(v) === v)) return '候補日ごとに選んでください';
    if ((v === 2 || v === 3) && whens.indexOf(a[ids[i] + 'when']) < 0) return '結論が出る時期を選んでください';
  }
  if (a.comment && String(a.comment).length > 100) return 'ひとことは100文字までです';
  return null;
}

function validateProfile(p) {
  p = p || {};
  if (String(p.now || '').length > 100) return '「いまの居場所・過ごし方」は100文字までです';
  if (String(p.area || '').length > 100) return '「住んでいるところ」は100文字までです';
  if (String(p.bio || '').length > 1000) return '「自己紹介」は1000文字までです';
  return null;
}

function hashPin(pin, salt, sha256hex) {
  return sha256hex(salt + ':' + pin);
}

if (typeof module !== 'undefined') module.exports = { LIMITS: LIMITS, normalizeName: normalizeName, validateName: validateName, validatePin: validatePin, validateText: validateText, validateAnswer: validateAnswer, validateProfile: validateProfile, hashPin: hashPin };
