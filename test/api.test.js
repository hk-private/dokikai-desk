const test=require('node:test'),assert=require('node:assert');
const crypto=require('node:crypto');
const {handle}=require('../src/gas/api.js');
const {fakeStore}=require('./fakeStore.js');
const sha=s=>crypto.createHash('sha256').update(s,'utf8').digest('hex');
const KEY=sha('test-pass');
for(const STR of [false,true]){
const T=(name,fn)=>test(name+(STR?' [strings]':''),fn);
function setup(extra){
  const cfg={keyHash:KEY,title:'2027年 同期会',start:'17時スタートを考えています',dates:[{id:'d1',label:'2/13(土)'},{id:'d2',label:'2/20(土)'}],whenOptions:['1月上旬','1月中旬','1月下旬','2月上旬'],decided:'',...extra};
  const store=fakeStore(cfg,{strings:STR});let clock=new Date('2026-12-21T12:00:00Z'),n=0;const deleted=[];
  const env={now:()=>clock,sha256hex:sha,randomToken:()=>'tok'+(++n),savePhoto:()=>'ph'+(++n),deletePhoto:id=>deleted.push(id)};
  const call=(act,body)=>handle({act,key:KEY,...body},store,env);
  return {store,env,call,deleted,advance:ms=>{clock=new Date(clock.getTime()+ms)}};
}
const ans={d1:1,d2:2,d2when:'1月中旬',comment:''};
T('wrong key rejected',()=>{
  const s=setup();const r=handle({act:'state',key:'x'},s.store,s.env);
  assert.deepEqual(r,{ok:false,error:'合言葉が違います'});
});
T('register then duplicate',()=>{
  const s=setup();assert.equal(s.call('register',{name:'小林 博喜',pin:'1234'}).ok,true);
  const r=s.call('register',{name:'小林博喜',pin:'9999'});assert.equal(r.ok,false);assert.match(r.error,/もう登録/);
});
T('login keeps data',()=>{
  const s=setup();const a=s.call('register',{name:'小林 博喜',pin:'1234'});
  assert.equal(s.call('saveAnswer',{token:a.token,...ans}).ok,true);
  const l=s.call('login',{name:'小林博喜',pin:'1234'});assert.equal(l.ok,true);assert.notEqual(l.token,a.token);
  const st=s.call('state',{token:l.token});assert.equal(st.answers[0].d2when,'1月中旬');
  assert.equal(s.call('state',{token:a.token}).ok,true);
});
T('lock after 5 failures',()=>{
  const s=setup();s.call('register',{name:'A',pin:'1234'});
  for(let i=0;i<5;i++)assert.equal(s.call('login',{name:'A',pin:'0000'}).ok,false);
  const r=s.call('login',{name:'A',pin:'1234'});assert.equal(r.ok,false);assert.match(r.error,/10分後/);
  s.advance(11*60000);assert.equal(s.call('login',{name:'A',pin:'1234'}).ok,true);
});
T('cannot touch others',()=>{
  const s=setup();const a=s.call('register',{name:'A',pin:'1111'});const b=s.call('register',{name:'B',pin:'2222'});
  s.call('saveProfile',{token:b.token,now:'京都',area:'',bio:''});
  s.call('saveProfile',{token:a.token,now:'大阪',area:'',bio:''});
  const B=s.store.t.members.find(m=>m.name==='B');assert.equal(B.now,'京都');
});
T('bad token rejected',()=>{
  const s=setup();const r=s.call('state',{token:'nope'});assert.equal(r.ok,false);assert.equal(r.relogin,true);
});
T('secrets never returned',()=>{
  const s=setup();const a=s.call('register',{name:'A',pin:'1111'});s.call('register',{name:'B',pin:'2222'});
  const txt=JSON.stringify(s.call('state',{token:a.token}));
  for(const w of['pinHash','salt','tokens','tok2'])assert.equal(txt.includes(w),false,w);
});
T('invalid answer rejected',()=>{
  const s=setup();const a=s.call('register',{name:'A',pin:'1111'});
  assert.equal(s.call('saveAnswer',{token:a.token,d1:2,d2:1}).ok,false);
});
T('duplicate cid ignored',()=>{
  const s=setup();const a=s.call('register',{name:'A',pin:'1111'});
  s.call('postTalk',{token:a.token,cid:'c1',text:'やあ'});s.call('postTalk',{token:a.token,cid:'c1',text:'やあ'});
  assert.equal(s.store.t.talk.filter(m=>m.kind==='msg').length,1);
  s.call('postUpdate',{token:a.token,cid:'u1',text:'近況',photos:[]});s.call('postUpdate',{token:a.token,cid:'u1',text:'近況',photos:[]});
  assert.equal(s.store.t.updates.length,1);
});
T('profile notice',()=>{
  const s=setup();const a=s.call('register',{name:'A',pin:'1111'});
  s.call('saveProfile',{token:a.token,now:'△△',area:'',bio:''});
  s.call('saveProfile',{token:a.token,now:'△△',area:'京都',bio:''});
  s.call('postUpdate',{token:a.token,cid:'u1',text:'近況',photos:[]});
  const n=s.store.t.talk.filter(m=>m.kind==='notice').map(m=>m.text);
  assert.deepEqual(n,['いまの居場所を『△△』に更新しました','プロフィールを更新しました','近況を載せました']);
});
T('photo limits',()=>{
  const s=setup();const a=s.call('register',{name:'A',pin:'1111'});
  assert.equal(s.call('postUpdate',{token:a.token,cid:'u',text:'x',photos:['a','b','c','d','e']}).ok,false);
  assert.equal(s.call('postUpdate',{token:a.token,cid:'u2',text:'',photos:['a']}).ok,true);
  assert.deepEqual(JSON.parse(s.store.t.updates[0].photoIds).length,1);
});
T('deleteMe removes all',()=>{
  const s=setup();const a=s.call('register',{name:'A',pin:'1111'});const b=s.call('register',{name:'B',pin:'2222'});
  s.call('saveAnswer',{token:a.token,...ans});s.call('postUpdate',{token:a.token,cid:'u',text:'x',photos:['p1','p2']});
  s.call('postTalk',{token:a.token,cid:'c',text:'hi'});s.call('postTalk',{token:b.token,cid:'c2',text:'yo'});
  const ids=JSON.parse(s.store.t.updates[0].photoIds);
  assert.equal(s.call('deleteMe',{token:a.token}).ok,true);
  const A=s.store.t.members.find(m=>m.name==='A')?s.store.t.members.find(m=>m.name==='A').id:(STR?'1':1);for(const n of['answers','updates'])assert.equal(s.store.t[n].filter(r=>r.memberId===A).length,0,n);
  assert.equal(s.store.t.members.filter(m=>m.id===A).length,0);
  assert.equal(s.store.t.talk.filter(m=>m.memberId===A||m.refMemberId===A).length,0);
  assert.equal(s.store.t.talk.length,1);
  assert.deepEqual(s.deleted.sort(),ids.sort());
});
T('talkSince returns newer only',()=>{
  const s=setup();const a=s.call('register',{name:'A',pin:'1111'});
  s.call('postTalk',{token:a.token,cid:'1',text:'one'});const first=s.store.t.talk[0].id;
  s.call('postTalk',{token:a.token,cid:'2',text:'two'});
  const r=s.call('talkSince',{token:a.token,afterId:first});assert.deepEqual(r.talk.map(m=>m.text),['two']);
});
T('final mode',()=>{
  const s=setup();const a=s.call('register',{name:'A',pin:'1111'});
  assert.equal(s.call('saveFinal',{token:a.token,attend:true,after:false}).ok,false);
  const s2=setup({decided:'d1'});const b=s2.call('register',{name:'B',pin:'1111'});
  assert.equal(s2.call('saveFinal',{token:b.token,attend:true,after:true}).ok,true);
  assert.equal(s2.call('state',{token:b.token}).answers[0].final,true);
});
T('answer types survive storage',()=>{
  const s=setup({decided:'d1'});const a=s.call('register',{name:'A',pin:'1111'});
  s.call('saveAnswer',{token:a.token,...ans});s.call('saveFinal',{token:a.token,attend:false,after:false});
  const x=s.call('state',{token:a.token}).answers[0];
  assert.equal(x.skip,false);assert.equal(x.d1,1);assert.equal(x.final,false);assert.equal(x.finalAfter,false);assert.equal(typeof x.memberId,typeof s.call('state',{token:a.token}).me.id);
});
T('save returns what the screen needs',()=>{
  const s=setup();const a=s.call('register',{name:'A',pin:'1111'});
  const p=s.call('saveProfile',{token:a.token,now:'京都',area:'',bio:''});
  assert.equal(p.members.find(m=>m.name==='A').now,'京都');assert.equal(p.talk.at(-1).kind,'notice');
  const u=s.call('postUpdate',{token:a.token,cid:'u',text:'近況',photos:[]});
  assert.equal(u.updates.length,1);assert.equal(u.talk.at(-1).text,'近況を載せました');assert.ok(u.members.length>=1);
  assert.equal(JSON.stringify(p).includes('pinHash'),false);
});
T('unknown act',()=>{const s=setup();assert.equal(s.call('zzz',{}).ok,false)});

}

test('buildDigest summarises what changed for the organizer',()=>{
  const {buildDigest}=require('../src/gas/api.js');
  const cfg={dates:[{id:'d1',label:'2/13(土)'},{id:'d2',label:'2/20(土)'}],whenOptions:['1月上旬','1月中旬'],title:'2027年 同期会'};
  const data={config:cfg,
    members:[{id:'1',name:'A',createdAt:'2026-12-22T01:00:00Z',updatedAt:''},{id:'2',name:'B',createdAt:'2026-12-01T00:00:00Z',updatedAt:'2026-12-22T02:00:00Z'},{id:'3',name:'C',createdAt:'2026-12-01T00:00:00Z',updatedAt:''}],
    answers:[{memberId:'1',skip:'false',d1:'2',d1when:'1月中旬',d2:'1',d2when:'',updatedAt:'2026-12-22T03:00:00Z'},{memberId:'3',skip:'true',updatedAt:'2026-12-01T00:00:00Z'}],
    updates:[{memberId:'2',createdAt:'2026-12-22T04:00:00Z'}],
    talk:[{id:'1',kind:'msg',createdAt:'2026-12-21T00:00:00Z'},{id:'2',kind:'msg',createdAt:'2026-12-22T05:00:00Z'},{id:'3',kind:'notice',createdAt:'2026-12-22T05:00:00Z'}]};
  const d=buildDigest(data,'2026-12-22T00:00:00Z');
  assert.equal(d.changed,true);
  assert.match(d.subject,/同期会デスク/);
  for(const w of['新しく登録：A','回答した・変えた：A','2/13(土)：② 前向きに予定を調整する（結論は1月中旬）','登録 3人','回答 2人','今回は見送り 1人','② 結論待ち：A（2/13(土)、1月中旬）','プロフィール・近況を更新：B','トークの新着 1件'])
    assert.ok(d.body.includes(w),w);
  const none=buildDigest(data,'2026-12-23T00:00:00Z');assert.equal(none.changed,false);
});
