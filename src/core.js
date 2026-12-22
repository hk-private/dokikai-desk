// 同期会デスク 共通処理（Apps Script と画面の両方で使う）
var OPTION_LABELS = { 1: '参加できる', 2: '前向きに予定を調整する', 3: '調整はするが可能性は低め', 4: '参加できない' };
var OPTION_MARKS = { 1: '①', 2: '②', 3: '③', 4: '④' };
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

function tally(answers, dateIds) {
  var r = { skip: [], dates: {} };
  dateIds.forEach(function (d) { r.dates[d] = { 1: [], 2: [], 3: [], 4: [] }; });
  (answers || []).forEach(function (a) {
    if (a.skip) { r.skip.push(a.memberId); return; }
    dateIds.forEach(function (d) { var v = Number(a[d]); if (r.dates[d][v]) r.dates[d][v].push(a.memberId); });
  });
  return r;
}

function listMembers(members, updates, sort) {
  var last = {}, count = {};
  (updates || []).forEach(function (u) {
    count[u.memberId] = (count[u.memberId] || 0) + 1;
    if (!last[u.memberId] || u.createdAt > last[u.memberId]) last[u.memberId] = u.createdAt;
  });
  var list = (members || []).filter(function (m) { return m.now || m.area || m.bio || count[m.id]; })
    .map(function (m) {
      var l = m.updatedAt || '';
      if (last[m.id] && last[m.id] > l) l = last[m.id];
      var o = {}; for (var k in m) o[k] = m[k]; o.lastAt = l; return o;
    });
  if (sort === 'abc') list.sort(function (a, b) { return a.name.localeCompare(b.name, 'ja'); });
  else list.sort(function (a, b) { return a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0; });
  return list;
}

function isNew(iso, now) {
  if (!iso) return false;
  var t = new Date(iso).getTime();
  return !isNaN(t) && now.getTime() - t <= 7 * 864e5;
}

if (typeof module !== 'undefined') module.exports = { OPTION_LABELS: OPTION_LABELS, OPTION_MARKS: OPTION_MARKS, tally: tally, listMembers: listMembers, isNew: isNew, LIMITS: LIMITS, normalizeName: normalizeName, validateName: validateName, validatePin: validatePin, validateText: validateText, validateAnswer: validateAnswer, validateProfile: validateProfile, hashPin: hashPin };
