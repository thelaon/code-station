function guardPreparation(pending,isClosed,closedError,make) {
 const key=Symbol('resource preparation');
 return new Promise((resolve,reject)=>{
  if(isClosed()){reject(closedError());return;}
  const p={resolve,reject,timer:null};pending.set(key,p);
  const check=()=>{if(isClosed()||pending.get(key)!==p)throw closedError();};
  Promise.resolve().then(()=>{check();return make(check);}).then(value=>{
   if(pending.get(key)!==p)return;
   pending.delete(key);resolve(value);
  },error=>{if(pending.get(key)===p){pending.delete(key);reject(error);}});
 });
}
