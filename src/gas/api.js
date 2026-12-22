// 同期会デスク API（Apps Script に依存しない。store と env を差し込む）
var CORE = (typeof module !== 'undefined') ? require('../core.js') : globalThis;

var PUBLIC_MEMBER = ['id', 'name', 'now', 'area', 'bio', 'updatedAt'];
var LOCK_FAILS = 5, LOCK_MS = 10 * 60000, MAX_TOKENS = 5, TALK_SHOWN = 200;

function apiErr(msg, extra) { var r = { ok: false, error: msg }; for (var k in extra || {}) r[k] = extra[k]; return r; }
function pick(o, keys) { var r = {}; keys.forEach(function (k) { r[k] = o[k] == null ? '' : o[k]; }); return r; }
function nextId(rows) { return rows.reduce(function (m, r) { return Math.max(m, Number(r.id) || 0); }, 0) + 1; }
function tokensOf(m) { try { return JSON.parse(m.tokens || '[]'); } catch (e) { return []; } }

function findByToken(store, token) {
  if (!token) return null;
  return store.all('members').filter(function (m) { return tokensOf(m).indexOf(token) >= 0; })[0] || null;
}

function issueToken(store, env, m) {
  var t = env.randomToken();
  var list = tokensOf(m); list.push(t); list = list.slice(-MAX_TOKENS);
  store.update('members', m.id, { tokens: JSON.stringify(list), failCount: 0, lockUntil: '' });
  return t;
}

function truthy(v) { return v === true || v === 'true' || v === 'TRUE'; }
function publicAnswer(a) {
  return { memberId: a.memberId, skip: truthy(a.skip), d1: Number(a.d1) || 0, d1when: a.d1when || '', d2: Number(a.d2) || 0, d2when: a.d2when || '', comment: a.comment || '', final: a.final === '' || a.final == null ? null : truthy(a.final), finalAfter: truthy(a.finalAfter), updatedAt: a.updatedAt || '' };
}
function publicUpdate(u) { var p; try { p = JSON.parse(u.photoIds || '[]'); } catch (e) { p = []; } return { id: u.id, memberId: u.memberId, text: u.text || '', photoIds: p, createdAt: u.createdAt }; }
function publicTalk(t) { return { id: t.id, memberId: t.memberId, kind: t.kind, text: t.text, refMemberId: t.refMemberId || '', createdAt: t.createdAt }; }

function screenBits(store) { return { members: store.all('members').map(function (x) { return pick(x, PUBLIC_MEMBER); }), talk: store.all('talk').map(publicTalk).slice(-TALK_SHOWN) }; }
function withBits(r, store) { var b = screenBits(store); r.members = b.members; r.talk = b.talk; return r; }

function addNotice(store, env, m, text) {
  store.insert('talk', { id: nextId(store.all('talk')), memberId: m.id, cid: '', kind: 'notice', text: text, refMemberId: m.id, createdAt: env.now().toISOString() });
}

function saveAnswerRow(store, env, m, patch) {
  var exists = store.all('answers').some(function (a) { return a.id === m.id; });
  patch.updatedAt = env.now().toISOString();
  if (exists) store.update('answers', m.id, patch);
  else { var row = { id: m.id, memberId: m.id, skip: false, d1: '', d1when: '', d2: '', d2when: '', comment: '', final: '', finalAfter: '' }; for (var k in patch) row[k] = patch[k]; store.insert('answers', row); }
}

var ACTIONS = {
  register: function (req, store, env) {
    var e = CORE.validateName(req.name) || CORE.validatePin(req.pin); if (e) return apiErr(e);
    var key = CORE.normalizeName(req.name);
    if (store.all('members').some(function (m) { return m.nameKey === key; })) return apiErr('その名前はもう登録されています。登録済みの方は「登録済みの方はこちら」から入ってください');
    var salt = env.randomToken(), now = env.now().toISOString();
    var m = { id: nextId(store.all('members')), name: String(req.name).trim(), nameKey: key, pinHash: CORE.hashPin(req.pin, salt, env.sha256hex), salt: salt, tokens: '[]', failCount: 0, lockUntil: '', now: '', area: '', bio: '', createdAt: now, updatedAt: '' };
    store.insert('members', m);
    return { ok: true, token: issueToken(store, env, m), me: pick(m, PUBLIC_MEMBER) };
  },
  login: function (req, store, env) {
    var key = CORE.normalizeName(req.name);
    var m = store.all('members').filter(function (x) { return x.nameKey === key; })[0];
    if (!m) return apiErr('名前か暗証番号が違います');
    var nowMs = env.now().getTime();
    if (m.lockUntil && nowMs < new Date(m.lockUntil).getTime()) return apiErr('暗証番号を5回間違えたため、10分後にもう一度お試しください');
    if (CORE.hashPin(String(req.pin), m.salt, env.sha256hex) !== m.pinHash) {
      var f = (Number(m.failCount) || 0) + 1;
      if (f >= LOCK_FAILS) store.update('members', m.id, { failCount: 0, lockUntil: new Date(nowMs + LOCK_MS).toISOString() });
      else store.update('members', m.id, { failCount: f });
      return apiErr('名前か暗証番号が違います');
    }
    return { ok: true, token: issueToken(store, env, m), me: pick(m, PUBLIC_MEMBER) };
  },
  state: function (req, store, env, m) {
    var cfg = store.config(); delete cfg.keyHash;
    var talk = store.all('talk').map(publicTalk);
    return { ok: true, config: cfg, me: pick(m, PUBLIC_MEMBER), members: store.all('members').map(function (x) { return pick(x, PUBLIC_MEMBER); }), answers: store.all('answers').map(publicAnswer), updates: store.all('updates').map(publicUpdate), talk: talk.slice(-TALK_SHOWN) };
  },
  saveAnswer: function (req, store, env, m) {
    var e = CORE.validateAnswer(req, store.config()); if (e) return apiErr(e);
    var p = req.skip ? { skip: true, d1: '', d1when: '', d2: '', d2when: '' } : { skip: false, d1: Number(req.d1), d1when: (req.d1 == 2 || req.d1 == 3) ? req.d1when : '', d2: Number(req.d2), d2when: (req.d2 == 2 || req.d2 == 3) ? req.d2when : '' };
    p.comment = String(req.comment || '').trim();
    saveAnswerRow(store, env, m, p);
    return { ok: true, answers: store.all('answers').map(publicAnswer) };
  },
  saveFinal: function (req, store, env, m) {
    if (!store.config().decided) return apiErr('まだ開催日が決まっていません');
    saveAnswerRow(store, env, m, { final: !!req.attend, finalAfter: !!req.after });
    return { ok: true, answers: store.all('answers').map(publicAnswer) };
  },
  saveProfile: function (req, store, env, m) {
    var e = CORE.validateProfile(req); if (e) return apiErr(e);
    var p = { now: String(req.now || '').trim(), area: String(req.area || '').trim(), bio: String(req.bio || '').trim() };
    var changed = p.now !== (m.now || '') || p.area !== (m.area || '') || p.bio !== (m.bio || '');
    if (!changed) return withBits({ ok: true, me: pick(m, PUBLIC_MEMBER) }, store);
    p.updatedAt = env.now().toISOString();
    store.update('members', m.id, p);
    addNotice(store, env, m, p.now && p.now !== (m.now || '') ? 'いまの居場所を『' + p.now + '』に更新しました' : 'プロフィールを更新しました');
    for (var k in p) m[k] = p[k];
    return withBits({ ok: true, me: pick(m, PUBLIC_MEMBER) }, store);
  },
  postUpdate: function (req, store, env, m) {
    var photos = req.photos || [], text = String(req.text || '');
    if (photos.length > CORE.LIMITS.photos) return apiErr('写真は1回に' + CORE.LIMITS.photos + '枚までです');
    if (!photos.length) { var e = CORE.validateText(text, CORE.LIMITS.update); if (e) return apiErr(e); }
    else if (text.length > CORE.LIMITS.update) return apiErr(CORE.LIMITS.update + '文字までです');
    for (var i = 0; i < photos.length; i++) if (String(photos[i]).length * 0.75 > CORE.LIMITS.photoBytes) return apiErr('写真が大きすぎます');
    var cid = String(req.cid || '');
    if (cid && store.all('updates').some(function (u) { return u.memberId === m.id && u.cid === cid; })) return withBits({ ok: true, updates: store.all('updates').map(publicUpdate) }, store);
    var ids = photos.map(function (b) { return env.savePhoto(b); });
    store.insert('updates', { id: nextId(store.all('updates')), memberId: m.id, cid: cid, text: text.trim(), photoIds: JSON.stringify(ids), createdAt: env.now().toISOString() });
    addNotice(store, env, m, '近況を載せました');
    return withBits({ ok: true, updates: store.all('updates').map(publicUpdate) }, store);
  },
  postTalk: function (req, store, env, m) {
    var e = CORE.validateText(req.text, CORE.LIMITS.talk); if (e) return apiErr(e);
    var cid = String(req.cid || '');
    var dup = cid && store.all('talk').some(function (t) { return t.memberId === m.id && t.cid === cid; });
    if (!dup) store.insert('talk', { id: nextId(store.all('talk')), memberId: m.id, cid: cid, kind: 'msg', text: String(req.text).trim(), refMemberId: '', createdAt: env.now().toISOString() });
    return { ok: true, talk: store.all('talk').map(publicTalk).slice(-TALK_SHOWN) };
  },
  talkSince: function (req, store, env, m) {
    var after = Number(req.afterId) || 0;
    return { ok: true, talk: store.all('talk').filter(function (t) { return Number(t.id) > after; }).map(publicTalk), members: store.all('members').map(function (x) { return pick(x, PUBLIC_MEMBER); }) };
  },
  deleteMe: function (req, store, env, m) {
    store.all('updates').filter(function (u) { return u.memberId === m.id; }).forEach(function (u) { publicUpdate(u).photoIds.forEach(function (id) { env.deletePhoto(id); }); });
    store.remove('updates', function (u) { return u.memberId === m.id; });
    store.remove('answers', function (a) { return a.memberId === m.id; });
    store.remove('talk', function (t) { return t.memberId === m.id || t.refMemberId === m.id; });
    store.remove('members', function (x) { return x.id === m.id; });
    return { ok: true };
  }
};

// 幹事あてのまとめ（since 以降の動き＋いまの集計）。data は各シートの行と config
function buildDigest(data, since) {
  var cfg = data.config || {}, dates = cfg.dates || [];
  var name = {}; (data.members || []).forEach(function (m) { name[String(m.id)] = m.name; });
  var after = function (t) { return t && String(t) > since; };
  var answers = (data.answers || []).filter(function (a) { return name[String(a.memberId)]; }).map(publicAnswer);
  var newMembers = (data.members || []).filter(function (m) { return after(m.createdAt); });
  var newAnswers = answers.filter(function (a) { return after(a.updatedAt); });
  var prof = {};
  (data.members || []).forEach(function (m) { if (after(m.updatedAt)) prof[String(m.id)] = 1; });
  (data.updates || []).forEach(function (u) { if (after(u.createdAt) && name[String(u.memberId)]) prof[String(u.memberId)] = 1; });
  var talkNew = (data.talk || []).filter(function (t) { return t.kind === 'msg' && after(t.createdAt); }).length;
  var profNames = Object.keys(prof).map(function (id) { return name[id]; });
  var changed = !!(newMembers.length || newAnswers.length || profNames.length || talkNew);
  var choice = function (a, d) {
    var v = a[d.id]; if (!v) return '';
    return '  ' + d.label + '：' + CORE.OPTION_MARKS[v] + ' ' + CORE.OPTION_LABELS[v] + (a[d.id + 'when'] ? '（結論は' + a[d.id + 'when'] + '）' : '');
  };
  var L = [(cfg.title || '同期会') + ' の動き（前回のお知らせ以降）', ''];
  if (newMembers.length) L.push('■新しく登録：' + newMembers.map(function (m) { return m.name; }).join('、'));
  if (newAnswers.length) {
    L.push('■回答した・変えた：' + newAnswers.map(function (a) { return name[String(a.memberId)]; }).join('、'));
    newAnswers.forEach(function (a) {
      L.push(' ' + name[String(a.memberId)]);
      if (a.skip) L.push('  今回は見送り'); else dates.forEach(function (d) { var c = choice(a, d); if (c) L.push(c); });
      if (a.comment) L.push('  ひとこと：' + a.comment);
    });
  }
  if (profNames.length) L.push('■プロフィール・近況を更新：' + profNames.join('、'));
  if (talkNew) L.push('■トークの新着 ' + talkNew + '件');
  var go = answers.filter(function (a) { return !a.skip; });
  L.push('', '― いまの集計 ―', '登録 ' + (data.members || []).length + '人／回答 ' + answers.length + '人／今回は見送り ' + (answers.length - go.length) + '人');
  dates.forEach(function (d) {
    L.push(d.label + '：' + [1, 2, 3, 4].map(function (k) { return CORE.OPTION_MARKS[k] + go.filter(function (a) { return a[d.id] === k; }).length; }).join(' '));
  });
  [2, 3].forEach(function (k) {
    var w = [];
    go.forEach(function (a) { dates.forEach(function (d) { if (a[d.id] === k) w.push(name[String(a.memberId)] + '（' + d.label + '、' + a[d.id + 'when'] + '）'); }); });
    if (w.length) L.push(CORE.OPTION_MARKS[k] + ' 結論待ち：' + w.join('／'));
  });
  if (cfg.decided) L.push('', '開催日：' + ((dates.filter(function (d) { return d.id === cfg.decided; })[0] || {}).label || cfg.decided) + '（最終の出欠に切り替え済み）');
  L.push('', 'https://hk-private.github.io/dokikai-desk/');
  var subject = '【同期会デスク】' + (changed ? '新しい動き（' + [newMembers.length && '登録' + newMembers.length, newAnswers.length && '回答' + newAnswers.length, profNames.length && '更新' + profNames.length, talkNew && 'トーク' + talkNew].filter(Boolean).join('・') + '）' : '動きなし');
  return { changed: changed, subject: subject, body: L.join('\n') };
}

var OPEN_ACTIONS = { register: 1, login: 1 };

function handle(req, store, env) {
  req = req || {};
  var cfg = store.config();
  if (!req.key || req.key !== cfg.keyHash) return apiErr('合言葉が違います');
  var fn = ACTIONS[req.act];
  if (!fn) return apiErr('不明な操作です');
  return store.lock(function () {
    if (OPEN_ACTIONS[req.act]) return fn(req, store, env);
    var m = findByToken(store, req.token);
    if (!m) return apiErr('もう一度、名前と暗証番号で入ってください', { relogin: true });
    return fn(req, store, env, m);
  });
}

if (typeof module !== 'undefined') module.exports = { handle: handle, buildDigest: buildDigest };
