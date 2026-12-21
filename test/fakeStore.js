// テスト用のメモリ上の Store
function fakeStore(config,opt){
  const sv=row=>{if(!(opt&&opt.strings))return {...row};const o={};for(const k in row)o[k]=row[k]==null?'':String(row[k]);return o};
  const t={members:[],answers:[],updates:[],talk:[]};
  return {
    t,
    all:n=>t[n].map(r=>({...r})),
    insert:(n,row)=>{t[n].push(sv(row))},
    update:(n,id,patch)=>{const r=t[n].find(r=>String(r.id)===String(id));if(r)Object.assign(r,sv(patch))},
    remove:(n,pred)=>{t[n]=t[n].filter(r=>!pred(r))},
    config:()=>JSON.parse(JSON.stringify(config)),
    lock:fn=>fn()
  };
}
module.exports={fakeStore};
