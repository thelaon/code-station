window.CQ_CLANG_COMPILE_ARGS=["-D_WASI_EMULATED_SIGNAL", "-target-feature", "+exception-handling", "-target-feature", "+multivalue", "-target-feature", "+reference-types", "-exception-model=wasm", "-mllvm", "-wasm-enable-sjlj", "-mllvm", "-wasm-use-legacy-eh=false", "-D_WASI_EMULATED_PROCESS_CLOCKS"];
(function(){
 'use strict';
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

 const tasks=new Map(),queue=[],encoder=new TextEncoder();let active=null,draining=false,compiler=null,compilerReady=null,assets=null,seq=0;
 const metrics={compilerStarts:0,compilerStops:0,executionStarts:0,executionStops:0};
 const fileMessages=['','单个内存文件最多 32 MiB，本次写入未完成。','文件数据缓冲最多 128 MiB，本次操作未完成。','最多同时打开 32 个文件或目录。','最多保留 256 个文件或目录项。','文件路径最多 1024 字节。'];
 const aborted=()=>Object.assign(new Error('任务已停止'),{name:'AbortError'});
 const resource=id=>{const n=document.getElementById(id);if(!n)throw Error('Clang 运行资源缺失');return n.textContent;};
 const decode=s=>new TextDecoder().decode(Uint8Array.from(atob(s.trim()),x=>x.charCodeAt(0)));
 const source=()=>['cq-clang-bundle','cq-clang-encoding','cq-clang-worker'].map(id=>decode(resource(id))).join('\n');
 const bounded=(s,cap)=>{const b=encoder.encode(String(s||''));if(b.length<=cap)return String(s||'');let t=new TextDecoder().decode(b.subarray(0,cap));while(encoder.encode(t).length>cap)t=t.slice(0,-1);return t;};
 const diagnostics=s=>bounded(String(s||'').replace(/\u001b\[[0-9;]*[A-Za-z]/g,'').split(/\r?\n/).map(x=>x.trimEnd()).filter(x=>x&&!/^\s*>|^\s*done\.?\s*$/.test(x)).join('\n'),65536);
 function client(expectReady,kind){
  const blob=URL.createObjectURL(new Blob([source()],{type:'text/javascript'}));let worker;try{worker=new Worker(blob);}finally{URL.revokeObjectURL(blob);}
  metrics[kind+'Starts']++;const pending=new Map();let closed=false,startupStage='resources';
  const close=reason=>{if(closed)return;closed=true;worker.terminate();metrics[kind+'Stops']++;for(const p of pending.values()){clearTimeout(p.timer);p.reject(reason||aborted());}pending.clear();};
  function wait(id,ms){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>close(Object.assign(Error(id==='ready'?(startupStage==='resources'?'运行资源准备超时':'编译环境初始化超时'):'执行等待超时'),{timeout:true})),ms);pending.set(id,{resolve,reject,timer});});}
  const ready=expectReady?wait('ready',20000):Promise.resolve();ready.catch(()=>{});
  worker.onmessage=({data:m})=>{if(closed)return;if(!m||typeof m!=='object'||typeof m.type!=='string'){close(Error('运行环境返回无效消息'));return;}if(m.type==='rx')return;const key=m.type==='ready'?'ready':m.id,p=pending.get(key);if(!p){if(m.type==='error'&&m.id==null)close(Error(m.message||'运行环境初始化失败'));return;}pending.delete(key);clearTimeout(p.timer);m.type==='error'?p.reject(Error(m.message||'运行环境失败')):p.resolve(m.result||m);};
  worker.onerror=e=>{e.preventDefault();close(Error(e.message||'运行环境失败'));};
  worker.addEventListener('messageerror',()=>close(Error('运行环境消息读取失败')));
  return {worker,ready,close,prepare:make=>guardPreparation(pending,()=>closed,aborted,make),initializing(){startupStage='initializing';},request(message,ms){if(closed)return Promise.reject(aborted());const id=++seq,result=wait(id,ms);try{worker.postMessage({...message,id});}catch(e){close(e);}return result;},get closed(){return closed;}};
 }
 function closeCompiler(reason){if(compiler)compiler.close(reason);compiler=null;compilerReady=null;}
 function assertLive(task){if(task.cancelled)throw aborted();}
 async function prepareCompiler(task){
  if(compiler&&!compiler.closed&&compilerReady)return compilerReady;
  task.phase='initializing';const c=client(true,'compiler');compiler=c;
  compilerReady=(async()=>{
   const transfer=await c.prepare(async check=>{
    check();assertLive(task);
    if(!assets){assets=JSON.parse(resource('cq-clang-assets')).map(a=>({...a,blob:new Blob([Uint8Array.from(atob(a.base64),x=>x.charCodeAt(0))]),base64:undefined}));document.getElementById('cq-clang-assets').remove();}
    const transfer=[];for(const a of assets){check();assertLive(task);const buffer=await a.blob.arrayBuffer();check();assertLive(task);transfer.push({path:a.path,sha256:a.sha256,buffer});}return transfer;
   });
   assertLive(task);if(compiler!==c)throw aborted();c.initializing();c.worker.postMessage({type:'init',assets:transfer},transfer.map(a=>a.buffer));await c.ready;assertLive(task);return c;
  })();try{return await compilerReady;}catch(e){if(compiler===c)closeCompiler(e);throw e;}
 }
 function failure(request,message){return {protocol:1,requestId:request.requestId,status:'tool_error',diagnostics:bounded(message,65536),cases:[]};}
 function settle(task,response){if(task.settled)return;task.settled=true;if(task.signal)task.signal.removeEventListener('abort',task.abort);if(tasks.get(task.request.requestId)===task)tasks.delete(task.request.requestId);task.resolve(response);}
 function cancel(id){const task=tasks.get(id);if(!task)return;task.cancelled=true;if(active===task){if(task.execution)task.execution.close();if(task.phase==='initializing'||task.phase==='compiling')closeCompiler(aborted());}settle(task,failure(task.request,'任务已停止'));}
 async function run(task){
  const r=task.request;assertLive(task);const c=await prepareCompiler(task);assertLive(task);task.phase='compiling';
  let built;try{built=await c.request({type:'compile',code:r.code,languageMode:r.languageMode,encoding:r.encoding||'utf-8',linkProfile:'all',compileArgs:window.CQ_CLANG_COMPILE_ARGS},60000);}catch(e){if(compiler===c)closeCompiler(e);throw e;}
  assertLive(task);const result={protocol:1,requestId:r.requestId,status:built.ok?'completed':'compile_error',diagnostics:diagnostics(built.diagnostics),entryCompatibility:built.entryCompatibility,cases:[]};if(!built.ok)return result;if(r.kind==='compile-only')return result;
  for(const t of r.tests){
   assertLive(task);task.phase='running';const files=StudyPackSchema.testFiles(t.inputFiles,t.expectedFiles),e=client(false,'execution');task.execution=e;
   let out;try{out=await e.request({type:'execute',artifact:built.artifact,stdin:t.stdin||'',encoding:r.encoding||'utf-8',inputFiles:files.inputFiles||[],outputNames:(files.outputFiles||[]).map(f=>f.name)},2000);}catch(error){assertLive(task);if(error.timeout)out={status:'timeout',stdout:'',stderr:'',exitCode:null};else throw error;}finally{e.close();if(task.execution===e)task.execution=null;}
   assertLive(task);let status=out.fileFlushFailed?'runtime_error':out.status,stdout=bounded(out.stdout,65536),stderr=bounded(out.stderr,65536-encoder.encode(stdout).length);if(status==='completed'&&(stdout!==out.stdout||stderr!==out.stderr))status='tool_error';
   const item={id:t.id,status,stdout,stderr,exitCode:out.exitCode,ms:out.runMs,stdoutBytes:out.stdoutBytes,stderrBytes:out.stderrBytes};
   if(fileMessages[out.fileLimit])item.fileLimit=fileMessages[out.fileLimit];if(out.fileFlushFailed)item.fileFlushFailed=true;
   if(status==='completed'&&out.exitCode===0&&!out.fileFlushFailed)item.outputFiles=out.outputFiles||[];
   result.cases.push(item);
  }return result;
 }
 async function drain(){if(draining)return;draining=true;try{while(queue.length){const task=queue.shift();if(task.cancelled||task.settled)continue;active=task;try{settle(task,await run(task));}catch(e){settle(task,failure(task.request,e.message||String(e)));}finally{if(active===task)active=null;}}}finally{draining=false;}}
 function execute(request,context){
  try{if(!request||request.protocol!==1||typeof request.requestId!=='string'||!request.requestId||typeof request.code!=='string'||encoder.encode(request.code).length>65536||!Array.isArray(request.tests)||request.tests.length<1||request.tests.length>32)throw Error('编程运行请求无效');const seen=new Set();for(const t of request.tests){if(!t||typeof t.id!=='string'||seen.has(t.id)||typeof t.stdin!=='string'||encoder.encode(t.stdin).length>16384)throw Error('测试用例无效');seen.add(t.id);StudyPackSchema.testFiles(t.inputFiles,t.expectedFiles);}}catch(e){return Promise.resolve(failure(request||{},e.message));}
  initModeControl();const mode=request.languageMode||document.getElementById('cq-c-mode')?.value||'legacy';if(!['c99','legacy'].includes(mode))return Promise.resolve(failure(request,'C 模式无效'));
  const signal=context&&context.signal;if(signal?.aborted)return Promise.resolve(failure(request,'任务已停止'));cancel(request.requestId);
  return new Promise(resolve=>{const task={request:JSON.parse(JSON.stringify({...request,languageMode:mode})),signal,resolve,cancelled:false,settled:false,phase:'queued',execution:null};task.abort=()=>cancel(task.request.requestId);tasks.set(task.request.requestId,task);if(signal)signal.addEventListener('abort',task.abort,{once:true});queue.push(task);drain();});
 }
 function shutdown(){for(const id of [...tasks.keys()])cancel(id);closeCompiler(aborted());}
 function cancelPreviews(){for(const task of [...tasks.values()])if(task.request.requestId.startsWith('paper-run-'))cancel(task.request.requestId);}
 let modeBound=false;const modeKey='cqframe.clang.c-mode.v1';
 function initModeControl(){const modeControl=document.getElementById('cq-c-mode');if(!modeControl||modeBound)return;modeBound=true;
  try{const saved=localStorage.getItem(modeKey);if(['legacy','c99'].includes(saved))modeControl.value=saved;}catch(_){}
  modeControl.addEventListener('change',()=>{shutdown();try{localStorage.setItem(modeKey,modeControl.value);}catch(_){}});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initModeControl,{once:true});else initModeControl();
 const adapter={protocol:1,name:'Clang C 本机运行',responseWaitMs:120000,execute,cancel};
 window.CQuizClangRuntime={adapter,execute,cancel,shutdown,cancelPreviews,inspect:()=>({active:active&&!active.settled?{id:active.request.requestId,phase:active.phase}:null,queued:queue.filter(t=>!t.settled).map(t=>t.request.requestId),tasks:tasks.size,compilerRunning:!!compiler&&!compiler.closed,metrics:{...metrics}})};
 window.CQuizProgrammingRuntime=window.CQuizClangRuntime;
 window.addEventListener('pagehide',shutdown);document.addEventListener('visibilitychange',()=>{if(document.hidden)shutdown();});
 if(window.CQuizProgramming)window.CQuizProgramming.connect(adapter);
})();

var CQuizProgrammingRuntime=window.CQuizClangRuntime;
