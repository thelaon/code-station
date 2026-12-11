'use strict';
(() => {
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

  let seq=0,compiler,compilerReady,assetBlobs,modulePromises,activeWorker,activeClient;
  const payload=window.BENCH_SCRIPTS;
  const resource=id=>document.getElementById(id).textContent;
  const encoder=new TextEncoder();
  const state={compilerStarts:0,phase:'loaded'};
  let resumeCompile;
  function pauseCompiled(ok){state.phase='compiled-paused';state.compileOk=ok;return new Promise(resolve=>resumeCompile=resolve);}
  const now=()=>performance.now();
  function client(source,expectLoaded=true) {
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));let worker;
    try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
    const pending=new Map();let closed=false;
    function close(reason=Error('Worker closed')){if(closed)return;closed=true;worker.terminate();for(const p of pending.values()){clearTimeout(p.timer);p.reject(reason);}pending.clear();}
    const loaded=expectLoaded?new Promise((resolve,reject)=>{pending.set('loaded',{resolve,reject,timer:setTimeout(()=>close(Error('Worker load timeout')),20000)});}):Promise.resolve();
    loaded.catch(()=>{});
    worker.onmessage=({data:m})=>{
      if(closed)return;if(!m||typeof m!=='object'||typeof m.type!=='string'){close(Error('Invalid Worker message'));return;}if(m.type==='rx')return;
      if(m.type==='error'&&m.id==null){close(Error(m.message+'\n'+(m.stack||'')));return;}
      const key=m.type==='loaded'||m.type==='ready'?'loaded':m.id,p=pending.get(key);
      if(!p)return;clearTimeout(p.timer);pending.delete(key);m.type==='error'?p.reject(Error(m.message)):p.resolve(m.result||m);
    };
    worker.onerror=e=>{e.preventDefault?.();close(Error(e.message||'Worker error'));};
    worker.addEventListener('messageerror',()=>close(Error('Worker message deserialization failed')));
    return {worker,loaded,request(m,timeout=30000){if(closed)return Promise.reject(Error('Worker closed'));const id=++seq;const result=new Promise((resolve,reject)=>{const timer=setTimeout(()=>close(Object.assign(Error('Worker timeout '+m.type),{timeout:true})),timeout);pending.set(id,{resolve,reject,timer});});try{worker.postMessage({...m,id});}catch(e){close(e);}return result;},prepare:make=>guardPreparation(pending,()=>closed,()=>Error('Worker closed'),make),close,get closed(){return closed;}};
  }
  function clangWorkerSource(){return resource('bundle')+'\n'+payload.encoding+'\n'+payload.clangWorker;}
  async function prepareClang(){
    if(compilerReady&&compiler&&!compiler.closed)return compilerReady;
    const started=now();let current,attempt;
    attempt=(async()=>{
      if(!assetBlobs){assetBlobs=JSON.parse(resource('assets')).map(a=>{const bytes=Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0));return{path:a.path,sha256:a.sha256,blob:new Blob([bytes])};});document.getElementById('assets').remove();}
      current=client(clangWorkerSource());compiler=current;state.compilerStarts++;
      const assets=await current.prepare(async check=>{const result=[];for(const a of assetBlobs){check();const buffer=await a.blob.arrayBuffer();check();result.push({path:a.path,sha256:a.sha256,buffer});}return result;});
      current.worker.postMessage({type:'init',assets},assets.map(a=>a.buffer));await current.loaded;
      state.prepareMs=now()-started;return {prepareMs:state.prepareMs};
    })().catch(error=>{if(compilerReady===attempt){current?.close(error);compiler=null;compilerReady=null;}throw error;});compilerReady=attempt;return attempt;
  }
  function tccWorkerSource(){
    let pilot=resource('res-program-worker');
    const replace=(a,b)=>{if(pilot.split(a).length!==2)throw Error('Frozen pilot observation shape changed');pilot=pilot.replace(a,b);};
    replace("new TextEncoder().encode(options.stdin || '')","(benchmarkEncoding==='gbk'?self.JudgeEncoding.encode(options.stdin||''):new TextEncoder().encode(options.stdin||''))");
    replace('new TextDecoder().decode(current.stdout.subarray(0,current.stdoutBytes))',"new TextDecoder(benchmarkEncoding).decode(current.stdout.subarray(0,current.stdoutBytes))");
    replace('new TextDecoder().decode(current.stderr.subarray(0,current.stderrBytes))',"new TextDecoder(benchmarkEncoding).decode(current.stderr.subarray(0,current.stderrBytes))");
    return ['res-wabt','res-runtime','res-engine','res-worker'].map(resource).join('\n')+'\n'+pilot+'\n'+payload.tccExtra;
  }
  async function submitTcc(job){
    const started=now(),c=client(tccWorkerSource());activeWorker=c.worker;
    let preparedAt,built;
    try{
      await c.loaded;
      if(!modulePromises)modulePromises=Promise.all(['res-tcc','res-libc'].map(id=>WebAssembly.compile(Uint8Array.from(atob(resource(id).trim()),x=>x.charCodeAt(0)))));
      const modules=await modulePromises;
      await c.request({type:'init',tccModule:modules[0],libcModule:modules[1],resources:resource('res-ide')});preparedAt=now();
      const compiledAt=now();built=await c.request({type:'compile',src:job.code,encoding:job.encoding});
      const compileMs=now()-compiledAt;
      const result={compileOk:built.ok,diagnostics:built.diagnostics,artifactBytes:built.artifactBytes||built.artifact?.byteLength||0,prepareMs:preparedAt-started,compileMs,compilerTimings:built.timings,cases:[]};
      if(payload.pauseAfterCompile)await pauseCompiled(built.ok);
      if(built.ok)for(const test of job.tests){
        state.phase='running';const t=now();const r=await c.request({type:'pilot-run',compilationId:built.compilationId,stdin:test.stdin,encoding:job.encoding,inputFiles:test.inputFiles||[],outputNames:(test.expectedFiles||[]).map(f=>f.name)},6500);
        result.cases.push({id:test.id,status:r.aborted||/^TLE/.test(r.error||'')?'timeout':r.errorCategory==='output_limit'?'output_limit':r.error?'runtime_error':'completed',stdout:r.stdout,stderr:r.stderr,exitCode:r.rc,error:r.error,outputFiles:r.outputFiles||[],elapsedMs:now()-t,executionMs:r.timings?.executionMs,runMs:r.ms,linearMemoryBytes:r.linearMemoryBytes,timings:r.timings});
      }
      result.totalMs=now()-started;return result;
    }finally{c.close();activeWorker=null;state.phase='ready';}
  }
  async function submitClang(job){
    const started=now();await prepareClang();const preparedAt=now();state.phase='compiling';
    const t=now(),built=await compiler.request({type:'compile',code:job.code,encoding:job.encoding,compileArgs:job.compileArgs||[],languageMode:job.languageMode||'c99',linkProfile:job.linkProfile||'default'},60000);
    const result={compileOk:built.ok,diagnostics:built.diagnostics,error:built.error,entryCompatibility:built.entryCompatibility,artifactBytes:built.artifactBytes,auditCommands:built.auditCommands,prepareMs:preparedAt-started,compileMs:now()-t,compilerTimings:{compileMs:built.compileMs},cases:[]};
    if(payload.pauseAfterCompile)await pauseCompiled(built.ok);
    if(built.ok)for(const test of job.tests){
      state.phase='running';const c=client(clangWorkerSource(),false);activeWorker=c.worker;activeClient=c;const start=now();
      try{
        let r;
        try{r=await c.request({type:'execute',artifact:built.artifact,stdin:test.stdin,encoding:job.encoding,inputFiles:test.inputFiles||[],outputNames:(test.expectedFiles||[]).map(f=>f.name)},2000);}
        catch(error){r={status:error.timeout?'timeout':'tool_error',stdout:'',stderr:'',exitCode:null,error:error.message||String(error)};}
        result.cases.push({...r,id:test.id,elapsedMs:now()-start});
      }finally{c.close();activeWorker=null;activeClient=null;}
    }
    result.totalMs=now()-started;state.phase='ready';return result;
  }
  window.Benchmark={state,prepare:prepareClang,quotaHostChecks:async()=>{await prepareClang();return compiler.request({type:'quota-host-checks'},60000);},inspectDriver:async(args)=>{await prepareClang();return compiler.request({type:'driver-flags',args});},resume(){const resolve=resumeCompile;resumeCompile=null;if(resolve)resolve();},submit(job){state.phase='preparing';return payload.backend==='tcc'?submitTcc(job):submitClang(job);},close(){if(activeClient)activeClient.close();if(activeWorker)activeWorker.terminate();if(compiler)compiler.close();compiler=null;compilerReady=null;},
    async diagnostics(){return{state,resourceBlobBytes:assetBlobs?.reduce((n,a)=>n+a.blob.size,0)||0};}};
})();
