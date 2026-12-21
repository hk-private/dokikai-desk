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
