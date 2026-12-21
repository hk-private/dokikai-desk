const test=require('node:test'),assert=require('node:assert');
const crypto=require('node:crypto');
const C=require('../src/core.js');
const sha=s=>crypto.createHash('sha256').update(s,'utf8').digest('hex');
const cfg={whenOptions:['1月上旬','1月中旬','1月下旬','2月上旬']};
test('normalizeName folds spaces and width',()=>{
  assert.equal(C.normalizeName('小林　博喜'),C.normalizeName('小林博喜'));
  assert.equal(C.normalizeName('小林 博喜'),C.normalizeName('小林博喜'));
  assert.equal(C.normalizeName('ｺﾊﾞﾔｼ'),'コバヤシ');
});
test('validateName',()=>{
  assert.notEqual(C.validateName(''),null);
  assert.notEqual(C.validateName('   '),null);
  assert.notEqual(C.validateName('あ'.repeat(21)),null);
  assert.equal(C.validateName('小林 博喜'),null);
});
test('validatePin',()=>{
  assert.notEqual(C.validatePin('123'),null);
  assert.notEqual(C.validatePin('12a4'),null);
  assert.equal(C.validatePin('0123'),null);
});
test('validateAnswer',()=>{
  assert.equal(C.validateAnswer({skip:true},cfg),null);
  assert.notEqual(C.validateAnswer({d1:2,d2:1},cfg),null);
  assert.notEqual(C.validateAnswer({d1:3,d2:1},cfg),null);
  assert.equal(C.validateAnswer({d1:3,d1when:'1月中旬',d2:4},cfg),null);
  assert.notEqual(C.validateAnswer({d1:2,d1when:'3月',d2:1},cfg),null);
  assert.notEqual(C.validateAnswer({d1:5,d2:1},cfg),null);
  assert.notEqual(C.validateAnswer({d1:1},cfg),null);
  assert.notEqual(C.validateAnswer({d1:1,d2:1,comment:'あ'.repeat(101)},cfg),null);
});
test('validateProfile',()=>{
  assert.equal(C.validateProfile({now:'',area:'',bio:''}),null);
  assert.notEqual(C.validateProfile({now:'あ'.repeat(101)}),null);
  assert.notEqual(C.validateProfile({bio:'あ'.repeat(1001)}),null);
});
test('validateText',()=>{
  assert.notEqual(C.validateText('   ',500),null);
  assert.notEqual(C.validateText('a'.repeat(501),500),null);
  assert.equal(C.validateText('こんにちは',500),null);
});
test('hashPin',()=>{assert.equal(C.hashPin('1234','s',sha),sha('s:1234'))});
test('LIMITS',()=>{assert.deepEqual(C.LIMITS,{talk:500,update:2000,photos:4,photoBytes:1500000})});
