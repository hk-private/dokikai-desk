const test=require('node:test'),assert=require('node:assert');
const {execSync}=require('node:child_process');const fs=require('node:fs');const crypto=require('node:crypto');
const root=__dirname+'/..';
test('build makes an encrypted, noindex page with the hint',{timeout:180000},()=>{
  const pass='テスト合言葉xyz';
  execSync('bash tools/build.sh dist/test-index.html',{cwd:root,env:{...process.env,DOKIKAI_PASS:pass,DOKIKAI_API:'https://script.google.com/macros/s/TEST/exec'},stdio:'pipe'});
  const plain=fs.readFileSync(root+'/dist/plain.html','utf8');
  assert.equal(plain.includes('__DOKIKAI_'),false);assert.equal(plain.includes('/*__CORE__*/'),false);
  assert.ok(plain.includes(crypto.createHash('sha256').update(pass,'utf8').digest('hex')));
  assert.ok(plain.includes('https://script.google.com/macros/s/TEST/exec'));
  assert.equal(plain.includes(pass),false);
  const enc=fs.readFileSync(root+'/dist/test-index.html','utf8');
  assert.equal((enc.match(/name="robots" content="noindex, nofollow"/g)||[]).length,1);
  assert.equal(enc.includes(pass),false);assert.ok(enc.includes('ヒント：院長'));assert.ok(enc.includes('第一日赤研修医<br>同期会デスク</p>'));
  assert.equal(enc.includes('script.google.com'),false);
});
test('build refuses without pass',()=>{
  assert.throws(()=>execSync('bash tools/build.sh dist/x.html',{cwd:root,env:{...process.env,DOKIKAI_PASS:'',DOKIKAI_API:'x'},stdio:'pipe'}));
});
