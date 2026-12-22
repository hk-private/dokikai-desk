const test=require('node:test'),assert=require('node:assert');
const W=require('../src/web/app.js');
test('esc removes markup',()=>{
  const s=W.esc('<img src=x onerror=1>"\'&');assert.equal(s.includes('<'),false);assert.equal(s.includes('"'),false);
});
test('fmtDate shows local month/day',()=>{assert.equal(W.fmtDate(new Date(2026,11,5,23,0).toISOString()),'12/5');assert.equal(W.fmtDate(''),'')});
test('photoUrl',()=>{assert.equal(W.photoUrl('abc'),'https://lh3.googleusercontent.com/d/abc=w1600')});
test('newCid is not purely numeric',()=>{const c=W.newCid();assert.match(c,/^c[0-9a-z]+$/);assert.notEqual(c,W.newCid())});
test('talkHTML escapes messages and names',()=>{
  const h=W.talkHTML([{id:1,memberId:2,kind:'msg',text:'<script>x</script>',createdAt:''},{id:2,memberId:2,kind:'notice',text:'<b>更新</b>',refMemberId:2,createdAt:''}],{2:{id:2,name:'<i>悪</i>'}},'1');
  assert.equal(/<script>|<i>|<b>更新/.test(h),false);
});
test('talkHTML marks own messages across id types',()=>{
  const h=W.talkHTML([{id:1,memberId:'1',kind:'msg',text:'hi',createdAt:''}],{1:{id:'1',name:'A'}},1);
  assert.match(h,/class="msg mine"/);
});
test('talkHTML skips rows of deleted members',()=>{
  assert.equal(W.talkHTML([{id:1,memberId:9,kind:'msg',text:'x',createdAt:''}],{},1),'');
});

test('unreadCounts counts others\' new items since last seen',()=>{
  const S={me:{id:'1'},
    talk:[{id:'1',memberId:'2'},{id:'2',memberId:'1'},{id:'3',memberId:'2'},{id:'4',memberId:'3'}],
    answers:[{memberId:'2',updatedAt:'2026-12-22T10:00:00Z'},{memberId:'1',updatedAt:'2026-12-22T12:00:00Z'},{memberId:'3',updatedAt:'2026-12-20T00:00:00Z'}],
    members:[{id:'1',name:'A',now:'x',area:'',bio:'',updatedAt:'2026-12-22T12:00:00Z'},{id:'2',name:'B',now:'y',area:'',bio:'',updatedAt:'2026-12-22T11:00:00Z'},{id:'3',name:'C',now:'z',area:'',bio:'',updatedAt:'2026-12-01T00:00:00Z'}],
    updates:[{memberId:'3',createdAt:'2026-12-22T09:00:00Z'}]};
  const seen={talk:'1',sched:'2026-12-21T00:00:00Z',list:'2026-12-21T00:00:00Z'};
  assert.deepEqual(W.unreadCounts(S,seen),{talk:2,sched:1,list:2});
  assert.deepEqual(W.unreadCounts(S,{}),{talk:0,sched:0,list:0});
});
