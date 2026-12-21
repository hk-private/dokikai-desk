// 動作確認用: dist/plain.html に、ブラウザ内で動く代わりの受付（api.js＋メモリ保存）を足して dist/demo.html を作る
const fs=require('fs');
let h=fs.readFileSync('dist/plain.html','utf8');
const api=fs.readFileSync('src/gas/api.js','utf8').replace(/^if \(typeof module.*$/m,'');
const fake=fs.readFileSync('test/fakeStore.js','utf8').replace(/module\.exports.*$/m,'');
const mock=`<script>${api}\n${fake}
(function(){var cfg={keyHash:window.DOKIKAI.key,title:'2027年 同期会',start:'17時スタートを考えています',dates:[{id:'d1',label:'2/13(土)'},{id:'d2',label:'2/20(土)'}],whenOptions:['1月上旬','1月中旬','1月下旬','2月上旬'],decided:''};
var st=fakeStore(cfg,{strings:true}),n=0;window.__store=st;window.__cfg=cfg;
st.config=function(){return JSON.parse(JSON.stringify(window.__cfg))};
async function sha(s){var b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
var shaSync={};
window.fetch=async function(u,o){var req=JSON.parse(o.body);if(req.pin)shaSync[req.pin]=1;
 var env={now:()=>new Date(),sha256hex:s=>{var h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return 'h'+h},randomToken:()=>'t'+(++n)+Math.random().toString(36).slice(2),savePhoto:()=>'p'+(++n),deletePhoto:()=>{}};
 await new Promise(r=>setTimeout(r,150));var r=handle(req,st,env);return {json:async()=>JSON.parse(JSON.stringify(r))}};})();
</script>`;
h=h.replace('</body>',mock+'\n</body>');
fs.writeFileSync('dist/demo.html',h);
