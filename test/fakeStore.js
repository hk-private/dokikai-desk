// テスト用のメモリ上の Store
function fakeStore(config){
  const t={members:[],answers:[],updates:[],talk:[]};
  return {
    t,
    all:n=>t[n].map(r=>({...r})),
    insert:(n,row)=>{t[n].push({...row})},
    update:(n,id,patch)=>{const r=t[n].find(r=>r.id===id);if(r)Object.assign(r,patch)},
    remove:(n,pred)=>{t[n]=t[n].filter(r=>!pred(r))},
    config:()=>JSON.parse(JSON.stringify(config)),
    lock:fn=>fn()
  };
}
module.exports={fakeStore};
