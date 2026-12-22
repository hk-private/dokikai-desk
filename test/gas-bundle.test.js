// 結合した apps-script.gs を、Google の代わりの部品の上で動かす
const test=require('node:test'),assert=require('node:assert');
const {execSync}=require('node:child_process');const fs=require('node:fs');const vm=require('node:vm');const crypto=require('node:crypto');
execSync('bash tools/build-gas.sh',{cwd:__dirname+'/..'});
const code=fs.readFileSync(__dirname+'/../dist/apps-script.gs','utf8');
function fakeSheet(name){const d=[];const o={reads:0,name,d,
  getName:()=>name,getLastRow:()=>d.length,getLastColumn:()=>d[0]?d[0].length:0,
  getDataRange:()=>{o.reads++;return {getValues:()=>d.map(r=>r.map(v=>v==null?'':String(v)))}},
  appendRow:r=>{d.push(r.map(v=>v==null?'':String(v)))},
  getRange:(r,c,nr,nc)=>({setValues:v=>{for(let i=0;i<v.length;i++)for(let j=0;j<v[i].length;j++){(d[r-1+i]=d[r-1+i]||[])[c-1+j]=String(v[i][j]??'')}},setNumberFormat:()=>{}}),
  deleteRow:r=>{d.splice(r-1,1)},setFrozenRows:()=>{}};return o}
function env(){const sheets={};const props={};const files={};let n=0;
  const ss={getSheetByName:k=>sheets[k]||null,insertSheet:k=>(sheets[k]=fakeSheet(k)),getId:()=>'SS',getSheets:()=>Object.values(sheets),deleteSheet:()=>{}};
  const g={};Object.assign(g,{
    SpreadsheetApp:{getActiveSpreadsheet:()=>ss,openById:()=>ss,getUi:()=>({createMenu:()=>({addItem(){return this},addToUi(){}})})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v}})},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    Utilities:{getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},
      computeDigest:(a,s)=>[...crypto.createHash('sha256').update(s,'utf8').digest()].map(b=>b>127?b-256:b),
      base64Decode:s=>[...Buffer.from(s,'base64')],newBlob:(b,t,nm)=>({b,t,nm})},
    DriveApp:{createFolder:nm=>({getId:()=>'F'}),getFolderById:()=>({createFile:b=>{const id='P'+(++n);files[id]={trashed:false};return{getId:()=>id,setSharing(){}}}}),
      getFileById:id=>({setTrashed:t=>{files[id].trashed=t}}),Access:{ANYONE_WITH_LINK:1},Permission:{VIEW:1}},
    __mail:[],__triggers:[],
    MailApp:{sendEmail:(to,sub,body)=>g.__mail.push({to,sub,body})},
    Session:{getEffectiveUser:()=>({getEmail:()=>'kobahim@gmail.com'})},
    ScriptApp:{getProjectTriggers:()=>g.__triggers,deleteTrigger:t=>{g.__triggers=g.__triggers.filter(x=>x!==t)},newTrigger:fn=>{const t={fn,getHandlerFunction:()=>fn};const b={timeBased:()=>b,everyDays:d=>{t.days=d;return b},atHour:h=>{t.hour=h;return b},inTimezone:z=>{t.tz=z;return b},create:()=>{g.__triggers.push(t);return t}};return b}},
    ContentService:{MimeType:{JSON:1,TEXT:2},createTextOutput:s=>({s,setMimeType(){return this}})},
    console});
  g.globalThis=g;vm.createContext(g);vm.runInContext(code,g);return {g,sheets,props,files}}
const sha=s=>crypto.createHash('sha256').update(s,'utf8').digest('hex');
function post(g,body){return JSON.parse(g.doPost({postData:{contents:JSON.stringify(body)}}).s)}
test('bundle: setup, key, register, state, photo, delete',()=>{
  const {g,sheets,files}=env();
  g.setup();g.setKeyHash_(sha('pw'));
  assert.ok(sheets.members&&sheets.answers&&sheets.updates&&sheets.talk&&sheets.config);
  const K=sha('pw');
  assert.equal(post(g,{act:'state',key:'x'}).ok,false);
  const r=post(g,{act:'register',key:K,name:'小林 博喜',pin:'1234'});assert.equal(r.ok,true,r.error);
  assert.equal(post(g,{act:'saveAnswer',key:K,token:r.token,d1:2,d1when:'1月中旬',d2:4}).ok,true);
  const st=post(g,{act:'state',key:K,token:r.token});
  assert.equal(st.ok,true);assert.equal(st.config.title,'2027年 同期会');assert.equal(st.config.dates[1].label,'2/20(土)');
  assert.equal(st.answers[0].d1when,'1月中旬');assert.equal(st.config.keyHash,undefined);
  const u=post(g,{act:'postUpdate',key:K,token:r.token,cid:'c1',text:'元気です',photos:[Buffer.from('jpg').toString('base64')]});assert.equal(u.ok,true,u.error);
  assert.equal(u.updates[0].photoIds.length,1);
  assert.equal(post(g,{act:'login',key:K,name:'小林博喜',pin:'1234'}).ok,true);
  assert.equal(post(g,{act:'deleteMe',key:K,token:r.token}).ok,true);
  assert.equal(sheets.members.d.length,1);assert.equal(Object.values(files).every(f=>f.trashed),true);
});
test('bundle: broken json gives friendly error',()=>{
  const {g}=env();g.setup();const r=JSON.parse(g.doPost({postData:{contents:'{'}}).s);assert.equal(r.ok,false);assert.match(r.error,/もう一度/);
});

test('bundle: each sheet is read at most once per request',()=>{
  const {g,sheets}=env();g.setup();g.setKeyHash_(sha('pw'));const K=sha('pw');
  const r=post(g,{act:'register',key:K,name:'A',pin:'1234'});
  for(const [act,body] of [['postTalk',{cid:'c1',text:'hi'}],['saveProfile',{now:'京都',area:'',bio:''}],['postUpdate',{cid:'u1',text:'x',photos:[]}],['state',{}],['saveAnswer',{d1:1,d2:4}],['deleteMe',{}]]){
    for(const s of Object.values(sheets))s.reads=0;
    const x=post(g,{act,key:K,token:r.token,...body});assert.equal(x.ok,true,act+':'+x.error);
    for(const s of Object.values(sheets))assert.ok(s.reads<=1,act+' read '+s.name+' '+s.reads+' times');
  }
});
test('bundle: data stays consistent across requests with caching',()=>{
  const {g}=env();g.setup();g.setKeyHash_(sha('pw'));const K=sha('pw');
  const a=post(g,{act:'register',key:K,name:'A',pin:'1234'});const b=post(g,{act:'register',key:K,name:'B',pin:'1234'});
  post(g,{act:'postTalk',key:K,token:a.token,cid:'1',text:'one'});post(g,{act:'postTalk',key:K,token:b.token,cid:'2',text:'two'});
  post(g,{act:'saveProfile',key:K,token:a.token,now:'X',area:'',bio:''});
  const st=post(g,{act:'state',key:K,token:b.token});
  assert.deepEqual(st.talk.map(t=>t.text),['one','two','いまの居場所を『X』に更新しました']);
  assert.deepEqual(st.talk.map(t=>Number(t.id)),[1,2,3]);
  assert.equal(st.members.find(m=>m.name==='A').now,'X');
  post(g,{act:'deleteMe',key:K,token:a.token});
  const st2=post(g,{act:'state',key:K,token:b.token});assert.deepEqual(st2.talk.map(t=>t.text),['two']);assert.equal(st2.members.length,1);
});

test('bundle: daily digest to the organizer',()=>{
  const {g}=env();g.setup();g.setKeyHash_(sha('pw'));const K=sha('pw');
  g.setupDigest_();
  assert.equal(g.__triggers.length,1);assert.equal(g.__triggers[0].fn,'sendDigest');assert.equal(g.__triggers[0].hour,7);assert.equal(g.__triggers[0].tz,'Asia/Tokyo');
  g.setupDigest_();assert.equal(g.__triggers.length,1);
  g.sendDigest();assert.equal(g.__mail.length,0);
  const until=Date.now()+3;while(Date.now()<until){} // 同じミリ秒に重ならないように
  const r=post(g,{act:'register',key:K,name:'小林 博喜',pin:'1234'});
  post(g,{act:'saveAnswer',key:K,token:r.token,d1:2,d1when:'1月中旬',d2:4});
  g.sendDigest();assert.equal(g.__mail.length,1);
  assert.equal(g.__mail[0].to,'kobahim@gmail.com');assert.match(g.__mail[0].sub,/同期会デスク/);assert.match(g.__mail[0].body,/新しく登録：小林 博喜/);
  g.sendDigest();assert.equal(g.__mail.length,1);
});
