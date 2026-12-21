const test=require('node:test'),assert=require('node:assert');
const C=require('../src/core.js');
test('tally excludes skip from dates',()=>{
  const t=C.tally([{memberId:1,skip:true},{memberId:2,d1:1,d2:2},{memberId:3,d1:4,d2:2}],['d1','d2']);
  assert.deepEqual(t.skip,[1]);
  assert.deepEqual(t.dates.d1[1],[2]);assert.deepEqual(t.dates.d1[4],[3]);
  assert.deepEqual(t.dates.d2[2],[2,3]);assert.deepEqual(t.dates.d2[1],[]);
});
const M=[{id:1,name:'山田 太郎',now:'',area:'',bio:'',updatedAt:'2026-12-01T00:00:00Z'},
{id:2,name:'佐藤 花子',now:'子育て中',area:'',bio:'',updatedAt:'2026-12-10T00:00:00Z'},
{id:3,name:'伊藤 健',now:'',area:'',bio:'',updatedAt:'2026-12-05T00:00:00Z'},
{id:4,name:'空白 さん',now:'',area:'',bio:'',updatedAt:'2026-12-20T00:00:00Z'}];
const U=[{memberId:1,createdAt:'2026-12-15T00:00:00Z'},{memberId:3,createdAt:'2026-12-02T00:00:00Z'}];
test('listMembers drops empty members',()=>{
  assert.deepEqual(C.listMembers(M,U,'new').map(m=>m.id).sort(),[1,2,3]);
});
test('listMembers new order uses latest of profile and updates',()=>{
  assert.deepEqual(C.listMembers(M,U,'new').map(m=>m.id),[1,2,3]);
});
test('listMembers abc order',()=>{
  const exp=M.slice(0,3).map(m=>m.name).sort((a,b)=>a.localeCompare(b,'ja'));
  assert.deepEqual(C.listMembers(M,U,'abc').map(m=>m.name),exp);
});
test('isNew within 7 days',()=>{
  const now=new Date('2026-12-21T12:00:00Z');
  assert.equal(C.isNew('2026-12-15T12:00:00Z',now),true);
  assert.equal(C.isNew('2026-12-13T12:00:00Z',now),false);
  assert.equal(C.isNew('',now),false);
});
