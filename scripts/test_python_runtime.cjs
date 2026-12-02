'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const {chromium}=require('./browser-tools.cjs'),root=path.resolve(__dirname,'..');
const app=path.resolve(process.env.CQUIZ_APP||path.join(root,'代码航站.html')),channel=process.argv[2]||'msedge';
const out=path.resolve(process.env.CQUIZ_REPORT_DIR||path.join(root,'dist/python-checks'));fs.mkdirSync(out,{recursive:true});
const dir=fs.mkdtempSync(path.join(out,channel+'-runtime-'));
const suite=JSON.parse(fs.readFileSync(path.join(root,'tests/python/runtime-cases.json'))).cases;
const report={channel,htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(app)).digest('hex'),suiteSha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'tests/python/runtime-cases.json'))).digest('hex'),cases:[],checks:[],errors:[],requests:[]};
let browser,context,p;let seq=0;
function save(){fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));}
function check(id,actual,detail){report.checks.push({id,passed:!!actual,detail});save();assert.ok(actual,id+' '+JSON.stringify(detail||''));}
async function run(code,stdin='',tests,signal=false){return p.evaluate(async({code,stdin,tests,id,signal})=>{
 const request={protocol:1,requestId:id,kind:'submit',language:'python',code,tests:tests||[{id:'a',stdin,expected:''}]};
 const controller=new AbortController();if(signal)window.activeController=controller;
 try{const response=await __pythonIntegration.execute(request,{signal:controller.signal});CQuizProgramming.inspectResponse(request,response);return response.status==='compile_error'?{status:'syntax_error',exitCode:1,stdout:'',stderr:response.diagnostics}:response.status==='tool_error'?{...response,stdout:'',stderr:''}:tests?response:response.cases[0];}
 catch(e){if(e.name==='AbortError')return {status:'cancelled',exitCode:null};throw e;}
},{code,stdin,tests,id:'runtime-'+(++seq),signal});}
async function reload(mode){await p.reload();await p.waitForFunction(()=>window.__pythonIntegration);if(mode==='public')await p.evaluate(()=>{document.getElementById('res-py-worker').textContent=document.getElementById('res-py-worker').textContent.replace('const snapshot = pyodide.makeMemorySnapshot();','throw new Error("test missing private snapshot API");const snapshot=null;');});}
function expected(test,r){const e=test.expected;if(e.status==='cancelled')return r.status==='cancelled';return r.status===e.status&&r.exitCode===e.exitCode&&r.stdout===e.stdout&&(e.stderrIncludes?r.stderr?.includes(e.stderrIncludes):r.stderr===e.stderr);}
(async()=>{try{
 browser=await chromium.launch({channel,headless:true});report.browserVersion=browser.version();context=await browser.newContext({offline:true});
 context.on('request',r=>{if(/^https?:/.test(r.url()))report.requests.push(r.url());});
 await context.addInitScript(()=>{
  window.__CQUIZ_TEST__=true;
  const Original=Worker,post=Original.prototype.postMessage,terminate=Original.prototype.terminate,live=new Set();
  window.pythonProbe={created:0,executions:0,cancelNext:false,live:()=>live.size,dropInit:0};
  window.Worker=function(...args){const w=new Original(...args);live.add(w);pythonProbe.created++;return w;};window.Worker.prototype=Original.prototype;
  Original.prototype.terminate=function(...args){live.delete(this);return terminate.apply(this,args);};
  Original.prototype.postMessage=function(data,...args){
   if(data.type==='init'&&pythonProbe.dropInit>0){pythonProbe.dropInit--;return;}
   const result=post.call(this,data,...args);
   if(data.type==='run'){pythonProbe.executions++;if(pythonProbe.cancelNext){pythonProbe.cancelNext=false;setTimeout(()=>__pythonIntegration.cancel(),40);}}
   return result;
  };
 });
 p=await context.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto(pathToFileURL(app).href);await p.waitForFunction(()=>window.__pythonIntegration);
 for(const mode of (process.argv.includes('--tail')?[]:['snapshot','public'])){
  await reload(mode);let start=Date.now();await p.evaluate(()=>__pythonIntegration.runtime.prepare());
  check(mode+'-prepare',await p.evaluate(mode=>__pythonIntegration.runtime.state().mode===(mode==='public'?'public-isolated':'snapshot-isolated'),mode),{ms:Date.now()-start});
  for(const test of suite){
   if(test.expected.status==='cancelled')await p.evaluate(()=>pythonProbe.cancelNext=true);
   const actual=await run(test.code,test.stdin),passed=expected(test,actual);
   report.cases.push({mode,id:test.id,passed,status:actual.status,exitCode:actual.exitCode,stdout:actual.stdout?.slice(0,200),stdoutBytes:Buffer.byteLength(actual.stdout||''),stderr:actual.stderr?.slice(0,800),diagnostics:actual.diagnostics});
   save();assert.ok(passed,mode+' '+test.id+' '+JSON.stringify(actual).slice(0,900));
   if(['syntax_error','runtime_error','timeout','output_limit','cancelled'].includes(test.expected.status)){const r=await run('print("recovered")');check(mode+'-'+test.id+'-recovery',r.status==='completed'&&r.stdout==='recovered\n');}
  }
  const clean=await run('import builtins,math,sys\nfrom pathlib import Path\nprint(hasattr(builtins,"station_marker"),math.sqrt(4),"dirty" in sys.path,Path("station-marker.txt").exists())');
  check(mode+'-clean-state',clean.stdout==='False 2.0 False False\n');
  check(mode+'-workers-released',await p.evaluate(()=>pythonProbe.live()===0));
  console.log(channel+' '+mode+' '+suite.length+' cases PASS');
 }
 await reload('snapshot');
 // A decoded Unicode cap must remain a valid application response.
 const under=await run('import sys\nsys.stdout.write("中"*21845);sys.stdout.flush()');check('unicode-below-cap',under.status==='completed'&&Buffer.byteLength(under.stdout)===65535);
 for(const [id,changes]of [['code-over',{code:'中'.repeat(21846)}],['input-over',{tests:[{id:'a',stdin:'中'.repeat(5462)}]}],['zero-cases',{tests:[]}],['33-cases',{tests:Array.from({length:33},(_,i)=>({id:String(i),stdin:''}))}],['duplicate-ids',{tests:[{id:'a',stdin:''},{id:'a',stdin:''}]}],['file-test',{tests:[{id:'a',stdin:'',inputFiles:[{name:'../a',data:'YQ=='}]}]}]]){
  const result=await p.evaluate(async changes=>{const r={protocol:1,requestId:'invalid',language:'python',kind:'submit',code:'print(1)',tests:[{id:'a',stdin:''}],...changes};return __pythonIntegration.execute(r);},changes);check('reject-'+id,result.status==='tool_error');
 }
 const compared=await p.evaluate(async()=>{
  const req={protocol:1,requestId:'alternatives',language:'python',kind:'submit',code:'print("B")',tests:[{id:'a',stdin:'',expected:'A',expectedAlternatives:['B']}]};const r=await __pythonIntegration.execute(req);const accepted=CQuizProgramming.inspectResponse(req,r).passed;
  req.requestId='whitespace';req.tests=[{id:'a',stdin:'',expected:'B '}];const wrong=CQuizProgramming.inspectResponse(req,await __pythonIntegration.execute(req)).passed;
  req.requestId='crlf';req.tests=[{id:'a',stdin:'',expected:'B\r\n'}];const normalized=CQuizProgramming.inspectResponse(req,await __pythonIntegration.execute(req)).passed;return {accepted,wrong,normalized};
 });check('existing-comparator-alternatives-spaces-crlf',compared.accepted===1&&compared.wrong===0&&compared.normalized===1,compared);
 // Repeat failures and recovery using the production two-second budget.
 for(let round=0;round<6;round++){
  const mutate=await run('import builtins,math,sys\nfrom pathlib import Path\nbuiltins.station_marker=1;math.sqrt=lambda n:999\nsys.path.append("dirty");Path("dirty.txt").write_text("x")\nprint("dirty")');check('stress-'+round+'-mutate',mutate.stdout==='dirty\n');
  const clean=await run('import builtins,math,sys\nfrom pathlib import Path\nprint(hasattr(builtins,"station_marker"),math.sqrt(9),"dirty" in sys.path,Path("dirty.txt").exists())');check('stress-'+round+'-isolate',clean.stdout==='False 3.0 False False\n');
  for(const [kind,code]of [['syntax_error','if :'],['runtime_error','1/0'],['output_limit','print("x"*70000)'],['timeout','print("started",flush=True)\nwhile True:pass']]){
   const r=await run(code);check('stress-'+round+'-'+kind,r.status===kind);const next=await run('print("ok")');check('stress-'+round+'-'+kind+'-recover',next.stdout==='ok\n');
  }
  const before=await p.evaluate(()=>pythonProbe.executions);const waiting=run('while True:pass','',undefined,true);await p.waitForFunction(n=>pythonProbe.executions>n,before);await p.evaluate(()=>activeController.abort());check('stress-'+round+'-signal-cancel',(await waiting).status==='cancelled');
  const allocate=await run('b=bytearray(4*1024*1024);b[0]=7\nprint(len(b),b[0])');check('stress-'+round+'-allocation',allocate.stdout==='4194304 7\n');
  check('stress-'+round+'-released',await p.evaluate(()=>pythonProbe.live()===0));
 }
 await reload();
 const entropy=[];for(let i=0;i<6;i++)entropy.push((await run('import random,os\nprint(random.random(),os.urandom(8).hex())')).stdout);
 check('random-and-system-entropy-not-repeated',new Set(entropy).size===6,entropy);
 await reload();
 const failCompile=await p.evaluate(async()=>{
  const compile=WebAssembly.compile;let count=0;WebAssembly.compile=async function(...args){if(count++===0)throw Error('injected compile failure');return compile.apply(this,args);};
  const req={protocol:1,requestId:'compile-failure',kind:'run',language:'python',code:'print("ok")',tests:[{id:'a',stdin:''}]};
  const failed=await __pythonIntegration.execute(req);req.requestId='compile-retry';const recovered=await __pythonIntegration.execute(req);WebAssembly.compile=compile;return {failed,recovered,count};
 });check('resource-compile-failure-retries',failCompile.failed.status==='tool_error'&&failCompile.recovered.cases[0].stdout==='ok\n'&&failCompile.count===2);
 await reload();
 const timeout=await p.evaluate(async()=>{
  const original=setTimeout;window.setTimeout=function(f,ms,...args){return original(f,ms===30000?40:ms,...args);};pythonProbe.dropInit=2;
  const r=await __pythonIntegration.execute({protocol:1,requestId:'init-timeout',language:'python',kind:'run',code:'print("not executed")',tests:[{id:'a',stdin:''}]});window.setTimeout=original;return {r,live:pythonProbe.live(),executions:pythonProbe.executions};
 });check('initialization-timeout-no-student-execution',timeout.r.status==='tool_error'&&timeout.live===0&&timeout.executions===0);check('initialization-timeout-recovery',(await run('print("retry")')).stdout==='retry\n');
 await reload();
 await p.evaluate(()=>__pythonIntegration.runtime.prepare());
 const stopped=await p.evaluate(async()=>{
  const native=Worker.prototype.postMessage;let restore=false;
  Worker.prototype.postMessage=function(data,...args){if(data.snapshot)data.snapshot.fill(255);if(data.type==='init'&&data.publicAPI){restore=true;setTimeout(()=>__pythonIntegration.cancel('public-initializing'),20);return;}return native.call(this,data,...args);};
  const request={protocol:1,requestId:'public-initializing',kind:'run',language:'python',code:'print("must not execute")',tests:[{id:'a',stdin:''}]};
  const pending=__pythonIntegration.execute(request).then(()=>false,e=>e.name==='AbortError');
  const cancelled=await pending;Worker.prototype.postMessage=native;return {cancelled,live:pythonProbe.live(),restore};
 });check('cancel-initialization-releases-workers',stopped.cancelled&&stopped.live===0,stopped);
 await reload();await run('print("pagehide")');
 const hidden=await p.evaluate(()=>{window.dispatchEvent(new PageTransitionEvent('pagehide'));return {state:__pythonIntegration.runtime.state(),live:pythonProbe.live()};});
 check('pagehide-releases-snapshot-and-workers',hidden.live===0&&hidden.state.snapshotBytes===0);check('pagehide-can-recreate-runtime',(await run('print("back")')).stdout==='back\n');
 check('zero-page-errors-and-network',report.errors.length===0&&report.requests.length===0,{errors:report.errors,requests:report.requests});
 report.ok=true;
}catch(e){report.ok=false;report.failure=e.stack;console.error(e.stack);}finally{save();if(context)await context.close();if(browser)await browser.close();}
console.log(JSON.stringify({dir,ok:report.ok,cases:report.cases.length,checks:report.checks.length,failure:report.failure}));if(!report.ok)process.exitCode=1;
})();
