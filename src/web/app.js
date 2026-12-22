// 第一日赤研修医同期会デスク 画面の処理
(function (root) {
  var CORE = (typeof module !== 'undefined') ? require('../core.js') : root;

  // ---- 純粋な部品（テスト対象） ----
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtDate(iso) { if (!iso) return ''; var d = new Date(iso); return isNaN(d) ? '' : (d.getMonth() + 1) + '/' + d.getDate(); }
  function photoUrl(id) { return 'https://lh3.googleusercontent.com/d/' + id + '=w1600'; }
  function newCid() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  var COL = ['#ff5a4e', '#2f7df6', '#14a06e', '#9b51e0', '#f0a400', '#00a3b4', '#e0457b'];
  function av(p) { return '<span class="av" style="background:' + COL[(Number(p.id) || 0) % COL.length] + '" aria-hidden="true">' + esc(String(p.name || '?').charAt(0)) + '</span>'; }
  function talkHTML(talk, byId, meId) {
    return (talk || []).map(function (m) {
      var p = byId[String(m.memberId)]; if (!p) return '';
      if (m.kind === 'notice') return '<div class="sys"><button data-prof="' + esc(p.id) + '"><b>' + esc(p.name) + '</b>さんが' + esc(m.text) + '（' + esc(fmtDate(m.createdAt)) + '）→ 見る</button></div>';
      var mine = String(m.memberId) === String(meId);
      return '<div class="msg' + (mine ? ' mine' : '') + '">' + av(p) + '<div><div class="pt meta">' + esc(p.name) + ' ・ ' + esc(fmtDate(m.createdAt)) + '</div><div class="bub">' + esc(m.text) + '</div></div></div>';
    }).join('');
  }

  // 前回見てから増えた、ほかの人の動きの数（seen にない種類は 0）
  function unreadCounts(S, seen) {
    var me = String(S.me && S.me.id), r = { talk: 0, sched: 0, list: 0 };
    if (seen.talk != null) r.talk = (S.talk || []).filter(function (t) { return Number(t.id) > Number(seen.talk) && String(t.memberId) !== me; }).length;
    if (seen.sched) r.sched = (S.answers || []).filter(function (a) { return String(a.memberId) !== me && a.updatedAt > seen.sched; }).length;
    if (seen.list) r.list = CORE.listMembers(S.members || [], S.updates || [], 'new').filter(function (m) { return String(m.id) !== me && m.lastAt > seen.list; }).length;
    return r;
  }

  if (typeof module !== 'undefined') { module.exports = { unreadCounts: unreadCounts, esc: esc, fmtDate: fmtDate, photoUrl: photoUrl, newCid: newCid, talkHTML: talkHTML }; return; }
  if (typeof document === 'undefined') return;

  // ---- ここから画面 ----
  var CFG = root.DOKIKAI || {};
  var OPTS = [[1, 'var(--ok)'], [2, 'var(--sky)'], [3, 'var(--mid)'], [4, 'var(--low)']].map(function (x) { return { k: x[0], m: CORE.OPTION_MARKS[x[0]], t: CORE.OPTION_LABELS[x[0]], c: x[1] }; });
  var S = { config: null, me: null, members: [], answers: [], updates: [], talk: [], sort: 'new', tab: 'sched', pending: [], timer: null };
  var $ = function (i) { return document.getElementById(i); };
  var store = {
    get: function () { try { return localStorage.getItem('dokikai.token') || ''; } catch (e) { return ''; } },
    set: function (t) { try { t ? localStorage.setItem('dokikai.token', t) : localStorage.removeItem('dokikai.token'); } catch (e) { } }
  };
  var token = store.get();
  var seenStore = {
    get: function () { try { return JSON.parse(localStorage.getItem('dokikai.seen') || '{}'); } catch (e) { return {}; } },
    set: function (v) { try { localStorage.setItem('dokikai.seen', JSON.stringify(v)); } catch (e) { } }
  };
  var seen = seenStore.get();
  function lastTalkId() { return S.talk.length ? S.talk[S.talk.length - 1].id : 0; }
  function markSeen(tab) {
    var now = new Date().toISOString();
    if (tab === 'talk') seen.talk = lastTalkId();
    if (tab === 'sched') seen.sched = now;
    if (tab === 'list' || tab === 'prof') seen.list = now;
    seenStore.set(seen); drawBadges();
  }
  function drawBadges() {
    if (!S.me) return;
    var u = unreadCounts(S, seen);
    ['sched', 'list', 'talk'].forEach(function (k) { var b = $('b-' + k); if (b) { b.textContent = u[k] > 99 ? '99+' : u[k]; b.hidden = !u[k]; } });
  }

  function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove('on'); }, 2600); }
  function show(s) { document.querySelectorAll('.screen').forEach(function (e) { e.classList.toggle('on', e.id === 's-' + s); }); }
  function byId() { var o = {}; S.members.forEach(function (m) { o[String(m.id)] = m; }); return o; }
  function mineAns() { return S.answers.filter(function (a) { return String(a.memberId) === String(S.me.id); })[0] || {}; }

  function call(act, body) {
    var req = { act: act, key: CFG.key, token: token };
    for (var k in body || {}) req[k] = body[k];
    return fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req) })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: '通信できませんでした。電波のよい所でもう一度お試しください' }; })
      .then(function (r) {
        if (!r.ok && r.relogin) { token = ''; store.set(''); show('reg'); }
        if (!r.ok) toast(r.error || 'うまくいきませんでした');
        return r;
      });
  }
  // 送信中はボタンを止める（二重送信を防ぐ）
  function busy(btn, p) {
    var label = btn.textContent; btn.disabled = true; btn.textContent = '送信中…';
    return p.then(function (r) { btn.disabled = false; btn.textContent = label; return r; });
  }

  function load() {
    return call('state').then(function (r) {
      if (!r.ok) return;
      S.config = r.config; S.me = r.me; S.members = r.members; S.answers = r.answers; S.updates = r.updates; S.talk = r.talk;
      $('who').textContent = S.me.name + ' さんとして使っています';
      $('hsub').textContent = '研修医同期の集まり ' + (S.config.title || '');
      if (seen.talk == null) { seen = { talk: lastTalkId(), sched: new Date().toISOString(), list: new Date().toISOString() }; seenStore.set(seen); }
      show('app'); setTab(S.tab);
    });
  }

  // ---- 日程・出欠 ----
  function dateLabel(id) { var d = (S.config.dates || []).filter(function (x) { return x.id === id; })[0]; return d ? d.label : id; }
  function drawSched() {
    var c = S.config, mine = mineAns();
    $('ctitle').textContent = c.title || ''; $('cstart').textContent = c.start || '';
    var decided = c.decided;
    $('askbox').hidden = !!decided; $('finalbox').hidden = !decided;
    if (decided) return drawFinal(mine);
    $('skip').checked = !!mine.skip;
    $('dates').innerHTML = (c.dates || []).map(function (d) {
      return '<div class="date"><h3>' + esc(d.label) + '</h3>' + OPTS.map(function (o) {
        var on = Number(mine[d.id]) === o.k, w = o.k === 2 || o.k === 3;
        return '<label class="opt" style="--c:' + o.c + '"><input type="radio" name="' + esc(d.id) + '" value="' + o.k + '"' + (on ? ' checked' : '') + '>' + o.m + ' ' + o.t + '</label>' +
          (w ? '<div class="when' + (on ? ' on' : '') + '" id="' + esc(d.id) + '-w' + o.k + '"><span class="note">結論が出る時期</span><select id="' + esc(d.id) + '-when' + o.k + '" aria-label="' + esc(d.label) + 'の結論が出る時期">' +
            (c.whenOptions || []).map(function (x) { return '<option' + (on && mine[d.id + 'when'] === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></div>' : '');
      }).join('') + '</div>';
    }).join('');
    $('cmt').value = mine.comment || '';
    grey(); drawSum();
  }
  function grey() { var off = $('skip').checked; $('dates').classList.toggle('off', off); $('dates').querySelectorAll('input,select').forEach(function (e) { e.disabled = off; }); }
  function drawSum() {
    var M = byId(), ids = (S.config.dates || []).map(function (d) { return d.id; });
    var ans = S.answers.filter(function (a) { return M[String(a.memberId)]; });
    var t = CORE.tally(ans, ids), nm = function (id) { return esc(M[String(id)].name); };
    var whenOf = {}; ans.forEach(function (a) { whenOf[a.memberId] = a; });
    $('nans').textContent = ans.length;
    $('sum').innerHTML = (S.config.dates || []).map(function (d) {
      var n = OPTS.map(function (o) { return t.dates[d.id][o.k].length; }), tot = n.reduce(function (a, b) { return a + b; }, 0) || 1;
      return '<div class="date"><h3>' + esc(d.label) + '</h3><div class="tally">' + OPTS.map(function (o, i) { return '<span style="width:' + (n[i] / tot * 100) + '%;background:' + o.c + '"></span>'; }).join('') + '</div>' +
        '<div class="legend">' + OPTS.map(function (o, i) { return '<span><b style="background:' + o.c + '"></b>' + o.m + ' ' + n[i] + '人</span>'; }).join('') + '</div>' +
        '<ul class="names">' + OPTS.map(function (o) {
          return t.dates[d.id][o.k].map(function (id) { var w = whenOf[id][d.id + 'when']; return '<li><span class="tag" style="--c:' + o.c + '">' + o.m + '</span><span>' + nm(id) + '</span>' + (w ? '<span class="due">結論は' + esc(w) + '</span>' : '') + '</li>'; }).join('');
        }).join('') + '</ul></div>';
    }).join('') +
      '<div class="date"><h3>今回は見送り</h3><ul class="names">' + (t.skip.map(function (id) { return '<li>' + nm(id) + '</li>'; }).join('') || '<li class="note">いません</li>') + '</ul></div>' +
      (ans.some(function (a) { return a.comment; }) ? '<div class="date"><h3>ひとこと</h3><ul class="names">' + ans.filter(function (a) { return a.comment; }).map(function (a) { return '<li><b>' + nm(a.memberId) + '</b>' + esc(a.comment) + '</li>'; }).join('') + '</ul></div>' : '');
  }
  function drawFinal(mine) {
    var M = byId(), ans = S.answers.filter(function (a) { return M[String(a.memberId)]; });
    var yes = ans.filter(function (a) { return a.final === true; }), no = ans.filter(function (a) { return a.final === false; });
    $('finalbox').innerHTML = '<div class="date"><h3>開催日：' + esc(dateLabel(S.config.decided)) + '</h3>' +
      '<div class="fin"><label class="opt" style="--c:var(--ok)"><input type="radio" name="fin" value="1"' + (mine.final === true ? ' checked' : '') + '>出席</label>' +
      '<label class="opt" style="--c:var(--low)"><input type="radio" name="fin" value="0"' + (mine.final === false ? ' checked' : '') + '>欠席</label></div>' +
      '<label class="chk" style="display:flex;gap:10px;align-items:center;font-weight:500"><input type="checkbox" id="fin-after"' + (mine.finalAfter ? ' checked' : '') + '>二次会にも参加</label>' +
      '<button class="btn" id="save-f">出欠を送る</button></div>';
    $('sum').innerHTML = '<div class="date"><h3>出席 ' + yes.length + '人（二次会 ' + yes.filter(function (a) { return a.finalAfter; }).length + '人）</h3><ul class="names">' +
      yes.map(function (a) { return '<li>' + esc(M[String(a.memberId)].name) + (a.finalAfter ? '<span class="note">二次会も</span>' : '') + '</li>'; }).join('') + '</ul></div>' +
      '<div class="date"><h3>欠席 ' + no.length + '人</h3><ul class="names">' + no.map(function (a) { return '<li>' + esc(M[String(a.memberId)].name) + '</li>'; }).join('') + '</ul></div>';
    $('nans').textContent = yes.length + no.length;
    $('save-f').onclick = function () {
      var r = document.querySelector('input[name=fin]:checked'); if (!r) return toast('出席か欠席を選んでください');
      busy($('save-f'), call('saveFinal', { attend: r.value === '1', after: $('fin-after').checked })).then(function (x) { if (x.ok) { S.answers = x.answers; drawSched(); toast('送りました'); } });
    };
  }

  // ---- みんな・プロフィール ----
  function lastUpdate(id) { return S.updates.filter(function (u) { return String(u.memberId) === String(id); }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }); }
  function drawList() {
    var now = new Date(), list = CORE.listMembers(S.members, S.updates, S.sort);
    $('so-new').setAttribute('aria-pressed', S.sort === 'new'); $('so-abc').setAttribute('aria-pressed', S.sort === 'abc');
    $('mems').innerHTML = list.map(function (p) {
      var u = lastUpdate(p.id)[0];
      return '<button class="mem" data-prof="' + esc(p.id) + '">' + av(p) + '<span><b>' + esc(p.name) + '</b>' + (CORE.isNew(p.lastAt, now) ? '<span class="new">新着</span>' : '') +
        '<span class="pt">' + esc(p.now || '') + (p.area ? ' ・ ' + esc(p.area) : '') + '</span><span class="snip">' + esc((u && u.text) || p.bio || '') + '</span><span class="pt">更新 ' + esc(fmtDate(p.lastAt)) + '</span></span></button>';
    }).join('') || '<p class="note">まだ誰も書いていません。「わたし」から最初の一人になってみませんか。</p>';
  }
  function drawProf(id) {
    var p = byId()[String(id)]; if (!p) return toast('この人のデータはもうありません');
    var f = [['いまの居場所・過ごし方', p.now], ['住んでいるところ', p.area], ['自己紹介・家族のこと・趣味', p.bio]].filter(function (x) { return x[1]; });
    var ups = lastUpdate(p.id);
    $('t-prof').innerHTML = '<button class="back" id="pback">← みんなに戻る</button><div class="prof">' + av(p) + '<div><h2>' + esc(p.name) + '</h2>' + (p.updatedAt ? '<div class="pt">更新 ' + esc(fmtDate(p.updatedAt)) + '</div>' : '') + '</div></div>' +
      '<dl>' + f.map(function (x) { return '<div class="fld"><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl>' +
      '<h3 style="margin:24px 0 4px">近況</h3>' + (ups.map(function (u) {
        return '<div class="upd"><div class="pt">' + esc(fmtDate(u.createdAt)) + '</div><div style="white-space:pre-wrap">' + esc(u.text) + '</div>' +
          (u.photoIds.length ? '<div class="pics">' + u.photoIds.map(function (pid) { return '<img loading="lazy" src="' + esc(photoUrl(pid)) + '" alt="' + esc(p.name) + 'さんの写真">'; }).join('') + '</div>' : '') + '</div>';
      }).join('') || '<p class="note">まだありません。</p>');
    setTab('prof');
  }

  // ---- トーク ----
  function drawTalk() { var tk = $('talk'); tk.innerHTML = talkHTML(S.talk, byId(), S.me.id); tk.scrollTop = tk.scrollHeight; }
  function pollTalk() {
    if (!S.me || document.hidden) return;
    var last = S.talk.length ? S.talk[S.talk.length - 1].id : 0;
    call('talkSince', { afterId: last }).then(function (r) {
      if (!r.ok || !r.talk.length) return;
      var tk = $('talk'), atBottom = tk.scrollHeight - tk.scrollTop - tk.clientHeight < 40;
      S.members = r.members; S.talk = S.talk.concat(r.talk);
      tk.innerHTML = talkHTML(S.talk, byId(), S.me.id);
      if (atBottom) tk.scrollTop = tk.scrollHeight;
      if (S.tab === 'talk') markSeen('talk'); else drawBadges();
    });
  }

  // ---- 写真の縮小（長辺1600px・JPEG） ----
  function shrink(file) {
    return new Promise(function (ok, ng) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL('image/jpeg', 0.8).split(',')[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ng(new Error('この写真は読み込めませんでした')); };
      img.src = url;
    });
  }

  // ---- タブ ----
  function setTab(t) {
    S.tab = t;
    ['sched', 'list', 'talk', 'me', 'prof'].forEach(function (k) { $('t-' + k).hidden = k !== t; });
    document.querySelectorAll('.tabs button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.t === t || (t === 'prof' && b.dataset.t === 'list')); });
    window.scrollTo(0, 0);
    if (t === 'sched') drawSched(); if (t === 'list') drawList(); if (t === 'talk') drawTalk();
    markSeen(t);
    if (t === 'me') { $('mnow').value = S.me.now || ''; $('marea').value = S.me.area || ''; $('mbio').value = S.me.bio || ''; }
  }

  // ---- 操作 ----
  function enterWith(act) {
    var name = $('rname').value.trim(), pin = $('rpin').value.trim();
    var e = CORE.validateName(name) || CORE.validatePin(pin); if (e) return toast(e);
    busy($(act === 'register' ? 'go-reg' : 'go-login'), call(act, { name: name, pin: pin })).then(function (r) {
      if (!r.ok) return;
      token = r.token; store.set(token); $('rpin').value = ''; S.tab = 'sched';
      load().then(function () { toast(act === 'register' ? '登録しました' : 'おかえりなさい'); });
    });
  }
  $('go-reg').onclick = function () { enterWith('register'); };
  $('go-login').onclick = function () { enterWith('login'); };
  $('skip').onchange = grey;
  document.addEventListener('change', function (e) {
    var n = e.target.name || '';
    if (S.config && (S.config.dates || []).some(function (d) { return d.id === n; })) [2, 3].forEach(function (k) { var w = $(n + '-w' + k); if (w) w.classList.toggle('on', e.target.value === String(k)); });
  });
  $('save-s').onclick = function () {
    var body = { skip: $('skip').checked, comment: $('cmt').value.trim() };
    if (!body.skip) {
      for (var i = 0; i < S.config.dates.length; i++) {
        var d = S.config.dates[i], r = document.querySelector('input[name="' + d.id + '"]:checked');
        if (!r) return toast(d.label + 'を選んでください');
        body[d.id] = Number(r.value);
        if (r.value === '2' || r.value === '3') body[d.id + 'when'] = $(d.id + '-when' + r.value).value;
      }
    }
    var e = CORE.validateAnswer(body, S.config); if (e) return toast(e);
    busy($('save-s'), call('saveAnswer', body)).then(function (r) { if (r.ok) { S.answers = r.answers; drawSum(); toast('回答を送りました'); } });
  };
  document.querySelector('.tabs').onclick = function (e) { var b = e.target.closest('button'); if (b) setTab(b.dataset.t); };
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-prof]'); if (b) drawProf(b.dataset.prof); if (e.target.id === 'pback') setTab('list'); });
  $('so-new').onclick = function () { S.sort = 'new'; drawList(); };
  $('so-abc').onclick = function () { S.sort = 'abc'; drawList(); };
  $('tsend').onclick = function () {
    var t = $('tmsg').value.trim(); if (!t) return;
    var e = CORE.validateText(t, CORE.LIMITS.talk); if (e) return toast(e);
    busy($('tsend'), call('postTalk', { cid: newCid(), text: t })).then(function (r) { if (r.ok) { S.talk = r.talk; $('tmsg').value = ''; drawTalk(); } });
  };
  $('save-me').onclick = function () {
    var body = { now: $('mnow').value.trim(), area: $('marea').value.trim(), bio: $('mbio').value.trim() };
    var e = CORE.validateProfile(body); if (e) return toast(e);
    busy($('save-me'), call('saveProfile', body)).then(function (r) { if (r.ok) { S.me = r.me; S.members = r.members; S.talk = r.talk; toast('保存しました'); } });
  };
  $('mfile').onchange = function (e) {
    var files = [].slice.call(e.target.files || []).slice(0, CORE.LIMITS.photos);
    if ((e.target.files || []).length > CORE.LIMITS.photos) toast('写真は' + CORE.LIMITS.photos + '枚までです');
    $('mprev').innerHTML = '<span class="note">写真を準備しています…</span>';
    Promise.all(files.map(shrink)).then(function (list) {
      S.pending = list; $('mprev').innerHTML = list.map(function (b) { return '<img src="data:image/jpeg;base64,' + b + '" alt="選んだ写真">'; }).join('');
    }).catch(function (err) { S.pending = []; $('mprev').innerHTML = ''; $('mfile').value = ''; toast(err.message); });
  };
  var upCid = newCid();
  $('post-up').onclick = function () {
    var t = $('mup').value.trim();
    if (!t && !S.pending.length) return toast('近況か写真を入れてください');
    busy($('post-up'), call('postUpdate', { cid: upCid, text: t, photos: S.pending })).then(function (r) {
      if (!r.ok) return;
      upCid = newCid(); S.pending = []; $('mup').value = ''; $('mprev').innerHTML = ''; $('mfile').value = '';
      S.updates = r.updates; S.members = r.members; S.talk = r.talk; toast('載せました。トークにお知らせが出ます');
    });
  };
  $('logout').onclick = function () { token = ''; store.set(''); seen = {}; seenStore.set(seen); show('reg'); toast('この端末からログアウトしました'); };
  $('del-me').onclick = function () { $('dlg').classList.add('on'); };
  $('dlg-no').onclick = function () { $('dlg').classList.remove('on'); };
  $('dlg-yes').onclick = function () {
    busy($('dlg-yes'), call('deleteMe')).then(function (r) {
      $('dlg').classList.remove('on'); if (!r.ok) return;
      token = ''; store.set(''); seen = {}; seenStore.set(seen); show('reg'); toast('すべて消しました');
    });
  };
  setInterval(pollTalk, 30000);
  var lastRefresh = Date.now();
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || !token || !S.me || Date.now() - lastRefresh < 60000) return;
    lastRefresh = Date.now();
    call('state').then(function (r) {
      if (!r.ok) return;
      S.members = r.members; S.answers = r.answers; S.updates = r.updates; S.talk = r.talk;
      if (S.tab === 'talk') drawTalk(); else if (S.tab === 'sched') drawSum(); else if (S.tab === 'list') drawList();
      markSeen(S.tab);
    });
  });

  if (token) load(); else show('reg');
})(typeof globalThis !== 'undefined' ? globalThis : this);
