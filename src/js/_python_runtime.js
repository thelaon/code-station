/* Application adapter; upstream Pyodide files remain unmodified. */
var CQuizPythonRuntime=(function(){
  'use strict';
  var bundlePromise, snapshot=null, preparation=null, warm=null, workerURL=null;
  var publicOnly=false, fallbackReason='', epoch=0, requestEpoch=0, activeRequest=null;
  var clients=new Set(), stats={seeds:0,restores:0,publicInitializations:0,executions:0,fallbacks:0};
  var encoder=new TextEncoder(),baseInitialized=false,warmKey='',libraryPreparation=null;
  var libraryBytes=new Map(),preparedKeys=new Set();
  async function assets(libraries){return Promise.all(PythonLibraries.selected(libraries).map(async function(record){
    if(!libraryBytes.has(record.id))libraryBytes.set(record.id,inflate('addon-'+record.id).catch(function(e){libraryBytes.delete(record.id);throw e;}));
    var bytes=await libraryBytes.get(record.id);return {record:record,bytes:bytes};
  }));}
  function profileKey(libraries){return PythonLibraries.normalize(libraries).join(',');}
  function closeWarm(){if(warm)warm.close();warm=null;warmKey='';}

  function aborted(){return new DOMException('运行已停止','AbortError');}
  async function inflate(name){
    var resource=document.getElementById('res-py-'+name);
    if(!resource)throw new Error('缺少内嵌 Python 运行资源：'+name);
    var bytes=Uint8Array.from(atob(resource.textContent.trim()),function(c){return c.charCodeAt(0);});
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  function bundle(){
    if(!bundlePromise)bundlePromise=(document.readyState==='loading'?new Promise(function(resolve){document.addEventListener('DOMContentLoaded',resolve,{once:true});}):Promise.resolve()).then(function(){return Promise.all(['wasm','stdlib','lock','loader','factory'].map(inflate));}).then(async function(parts){
      var module=await WebAssembly.compile(parts[0]);
      var script=new Blob([parts[4],'\n',parts[3],'\n',document.getElementById('res-py-worker').textContent],{type:'application/javascript'});
      return {module:module,stdlib:parts[1],lock:JSON.parse(new TextDecoder().decode(parts[2])),script:script,wasm:null};
    }).catch(function(e){bundlePromise=null;throw e;});
    return bundlePromise;
  }
  function client(b,kind,addons,libraries){
    if(!workerURL)workerURL=URL.createObjectURL(b.script);
    var worker=new Worker(workerURL),c={worker:worker,closed:false,run:null,metadata:null};
    var accept,reject,settled=false;
    c.ready=new Promise(function(a,r){accept=a;reject=r;});
    var timer=setTimeout(function(){c.close(new Error('Python 初始化超时'));},30000);
    c.close=function(error){
      if(c.closed)return;c.closed=true;clearTimeout(timer);worker.terminate();clients.delete(c);
      if(warm===c)warm=null;
      if(!settled){settled=true;reject(error||aborted());}
      if(c.run)c.run.finish({status:'cancelled',exitCode:null});
    };
    clients.add(c);
    worker.onmessage=function(event){
      if(c.closed)return;var d=event.data;
      if(d.type==='ready'||d.type==='snapshot'){
        if(settled)return;if(d.type==='ready'&&d.environmentId!==msg.environmentId){c.close(new Error('Python运行器未确认库配置'));return;}settled=true;clearTimeout(timer);c.metadata=d;accept(c);
      }else if(d.type==='output'&&c.run)c.run.parts[d.stream].push(d.chunk);
      else if(d.type==='result'&&c.run)c.run.finish(d.result);
      else if(d.type==='error'){
        if(c.run)c.run.finish({status:'tool_error',exitCode:null,diagnostics:d.message});
        c.close(new Error(d.message));
      }
    };
    worker.onerror=function(event){event.preventDefault();if(c.run)c.run.finish({status:'tool_error',exitCode:null,diagnostics:event.message});c.close(new Error(event.message));};
    addons=addons||[];libraries=libraries||[];
    var lock=b.lock;
    if(addons.length){lock={info:b.lock.info,packages:Object.assign({},b.lock.packages)};addons.forEach(function(a){if(a.record.package)lock.packages[a.record.package.name]=a.record.package;});}
    var msg={type:'init',lock:lock,environmentId:PythonLibraries.environment(libraries),libraries:libraries,addons:[],workerCreatedEpochMs:performance.timeOrigin+performance.now()},transfers=[];
    addons.forEach(function(a){var bytes=a.bytes.slice();msg.addons.push({id:a.record.id,file:a.record.file,sha256:a.record.sha256,package:a.record.package&&a.record.package.name,bytes:bytes});transfers.push(bytes.buffer);});
    function copy(key,value){if(value){msg[key]=value.slice();transfers.push(msg[key].buffer);}}
    copy('stdlib',b.stdlib);
    if(kind==='public'){msg.publicAPI=true;copy('wasm',b.wasm);stats.publicInitializations++;}
    else {msg.module=b.module;if(kind==='seed'){msg.prepareSnapshot=true;stats.seeds++;}else{copy('snapshot',snapshot);stats.restores++;}}
    try{worker.postMessage(msg,transfers);}catch(e){c.close(e);}
    return c;
  }
  async function publicClient(b,token,task,addons,libraries){
    if(!b.wasm)b.wasm=await inflate('wasm');
    if(token!==epoch||task&&(task.cancelled||task.token!==requestEpoch))throw aborted();
    var c=client(b,'public',addons,libraries);if(task)task.client=c;
    await c.ready;if(token!==epoch||task&&(task.cancelled||task.token!==requestEpoch)){c.close();throw aborted();}return c;
  }
  function disableSnapshot(error){publicOnly=true;snapshot=null;fallbackReason=String(error.message||error);stats.fallbacks++;}
  async function prepareBase(){
    if(baseInitialized||snapshot||warm&&!warm.closed)return state();
    if(preparation)return preparation.promise;
    var token=epoch,task={promise:null};
    task.promise=(async function(){
      try{
        var b=await bundle();if(token!==epoch)throw aborted();
        if(!publicOnly){
          var seed=client(b,'seed');
          try{await seed.ready;if(token!==epoch)throw aborted();if(!(seed.metadata.snapshot instanceof Uint8Array)||!seed.metadata.snapshot.length)throw new Error('Python 快照格式无效');snapshot=seed.metadata.snapshot;}
          catch(error){if(token!==epoch||error.name==='AbortError')throw error;disableSnapshot(error);}
          finally{seed.close();}
        }
        if(publicOnly)warm=await publicClient(b,token);
        baseInitialized=true;preparedKeys.add('');return state();
      }finally{if(preparation===task)preparation=null;}
    })();preparation=task;return task.promise;
  }
  async function prepare(libraries){
    libraries=PythonLibraries.normalize(libraries);var key=profileKey(libraries),token=epoch;
    await prepareBase();if(token!==epoch)throw aborted();
    if(!key){if(warm&&warmKey)closeWarm();return state();}
    if(libraryPreparation){await libraryPreparation.promise;if(token!==epoch)throw aborted();if(warm&&!warm.closed&&warmKey===key)return state();}
    if(warm&&!warm.closed&&warmKey===key)return state();
    var job={promise:null};
    job.promise=(async function(){
      var b=await bundle(),a=await assets(libraries);if(token!==epoch)throw aborted();closeWarm();
      var c;
      if(publicOnly)c=await publicClient(b,token,null,a,libraries);
      else{c=client(b,'restore',a,libraries);try{await c.ready;}catch(e){c.close();if(token!==epoch||e.name==='AbortError')throw e;disableSnapshot(e);c=await publicClient(b,token,null,a,libraries);}}
      if(token!==epoch){c.close();throw aborted();}warm=c;warmKey=key;preparedKeys.add(key);return state();
    })();libraryPreparation=job;
    try{return await job.promise;}finally{if(libraryPreparation===job)libraryPreparation=null;}
  }
  function readyFor(configs){return state().ready&&configs.every(function(l){return preparedKeys.has(profileKey(l));})&&(!configs.length||!configs[0].length||warm&&!warm.closed&&warmKey===profileKey(configs[0]));}
  async function preparePaper(configs){
    var unique=[];configs.forEach(function(l){l=PythonLibraries.normalize(l);if(!unique.some(function(x){return profileKey(x)===profileKey(l);}))unique.push(l);});
    if(unique.length>8)throw new Error('单卷最多8种Python库配置');
    var token=epoch;for(var i=unique.length-1;i>=0;i--){if(token!==epoch)throw aborted();if(i===0||!preparedKeys.has(profileKey(unique[i])))await prepare(unique[i]);}return state();
  }
  function cancel(id){
    if(id&&activeRequest&&activeRequest.id!==id)return;
    requestEpoch++;if(activeRequest){activeRequest.cancelled=true;if(activeRequest.client)activeRequest.client.close();activeRequest=null;}
  }
  function dispose(){
    epoch++;cancel();snapshot=null;preparation=null;libraryPreparation=null;warm=null;warmKey='';baseInitialized=false;preparedKeys.clear();
    Array.from(clients).forEach(function(c){c.close();});
  }
  function state(){return {ready:!!(baseInitialized||snapshot||warm&&!warm.closed),mode:publicOnly?'public-isolated':'snapshot-isolated',fallbackReason:fallbackReason,preparing:!!preparation,snapshotBytes:snapshot?snapshot.length:0,workers:clients.size,preparedLibraries:Array.from(preparedKeys),loadedLibraryResources:Array.from(libraryBytes.keys()),stats:Object.assign({},stats)};}
  function decode(parts){var decoder=new TextDecoder();return parts.map(function(b){return decoder.decode(b,{stream:true});}).join('')+decoder.decode();}
  function displayText(text,remaining){
    var bytes=encoder.encode(text);
    // Streaming decode omits an incomplete final UTF-8 character at the cap.
    return bytes.length<=remaining?text:new TextDecoder().decode(bytes.subarray(0,remaining),{stream:true});
  }
  async function runOne(code,test,task,libraries){
    var start=performance.now(),token=epoch;
    var files=StudyPackSchema.testFiles(test.inputFiles,test.expectedFiles,'python',test.fileProtocol,test.windowsPaths);
    function check(){if(token!==epoch||task.cancelled||task.token!==requestEpoch)throw aborted();}
    libraries=PythonLibraries.normalize(libraries);var key=profileKey(libraries);
    await prepareBase();check();var b=await bundle(),a=await assets(libraries);check();var c;
    if(warm&&warmKey!==key)closeWarm();
    if(publicOnly){c=warm;warm=null;if(!c)c=await publicClient(b,token,task,a,libraries);}
    else {
      c=warm;warm=null;if(!c)c=client(b,'restore',a,libraries);task.client=c;
      try{await c.ready;}
      catch(error){
        c.close();check();disableSnapshot(error);
        // This retry occurs before student code has been sent to either worker.
        c=await publicClient(b,token,task,a,libraries);
      }
    }
    preparedKeys.add(key);task.client=c;try{check();}catch(error){c.close();throw error;}
    return new Promise(function(resolve){
      var done=false,parts={stdout:[],stderr:[]},runStart=performance.now();
      var timer=setTimeout(function(){finish({status:'timeout',exitCode:null});},2000);
      function finish(result){
        if(done)return;done=true;clearTimeout(timer);c.run=null;task.client=null;c.close();
        var stdout=result.stdout instanceof Uint8Array?new TextDecoder().decode(result.stdout):decode(parts.stdout);
        var stderr=result.stderr instanceof Uint8Array?new TextDecoder().decode(result.stderr):decode(parts.stderr);
        if(encoder.encode(stdout).length+encoder.encode(stderr).length>65536){
          stdout=displayText(stdout,65536);stderr=displayText(stderr,65536-encoder.encode(stdout).length);
          if(result.status==='completed')result.status='output_limit';
        }
        resolve(Object.assign({},result,{id:test.id,stdout:stdout,stderr:stderr,ms:performance.now()-runStart,wallMs:performance.now()-start,mode:publicOnly?'public-isolated':'snapshot-isolated'}));
      }
      c.run={finish:finish,parts:parts};stats.executions++;
      try{c.worker.postMessage({type:'run',code:code,stdin:test.stdin,inputFiles:files.inputFiles,outputNames:(files.outputFiles||[]).map(function(file){return file.name;}),fileProtocol:test.fileProtocol,windowsPaths:test.windowsPaths,outputLimitBytes:65536});}catch(error){finish({status:'tool_error',exitCode:null,diagnostics:error.message});}
    });
  }
  async function inspectDatabases(test,result,task){
    var expected=test.databaseChecks,files=result.outputFiles||[];
    var available=expected.filter(function(db){return files.some(function(f){return f.name===db.file&&f.state==='present';});});
    var descriptors=available.map(function(db){return {file:db.file,tables:db.tables.map(function(t){return {name:t.name,columns:t.columns};})};});
    var seeds=available.map(function(db){return files.find(function(f){return f.name===db.file;});});
    var actual=[];
    if(seeds.length){
      var code=document.getElementById('res-py-database-checker').textContent;
      var probe=await runOne(code,{id:'database-inspector',stdin:JSON.stringify(descriptors),fileProtocol:4,inputFiles:seeds.map(function(f){return {name:f.name,data:f.data};})},task,['sqlite3']);
      if(task.cancelled||task.token!==requestEpoch||probe.status==='cancelled')throw aborted();
      if(probe.status!=='completed'||probe.exitCode!==0)throw new Error('数据库检查环境未完成，请重试；未提交分数');
      try{actual=JSON.parse(probe.stdout);}catch(e){throw new Error('数据库检查结果格式无效');}
      if(!Array.isArray(actual)||actual.length!==available.length||actual.some(function(r,i){return !r||r.file!==available[i].file;}))throw new Error('数据库检查结果不完整');
      if(actual.some(function(r){return r.error==='result_limit';}))throw new Error('数据库检查回包超过容量，未计分；请缩小核对范围');
    }
    result.databaseProtocol=1;result.databaseResults=expected.map(function(db){var good=PythonLibraries.compareDatabase(db,actual.find(function(a){return a.file===db.file;}));return {file:db.file,good:good,reason:good?'表数据符合':'文件缺失、数据库无效或指定表数据不符'};});
    return result;
  }
  async function execute(request,context){
    cancel();var task={id:request.requestId,token:requestEpoch,cancelled:false,client:null};activeRequest=task;
    var signal=context&&context.signal,abort=function(){cancel(task.id);};
    if(signal){signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();}
    var response={protocol:1,requestId:request.requestId,status:'completed',diagnostics:'',cases:[],runtime:'Pyodide 0.29.3 / CPython 3.13.2'};
    try{
      if(request.protocol!==1||!['run','submit'].includes(request.kind)||typeof request.code!=='string'||encoder.encode(request.code).length>65536||!Array.isArray(request.tests)||!request.tests.length||request.tests.length>32)throw new Error('Python 请求格式或容量不符合限制');
      var libraries=PythonLibraries.normalize(request.pythonLibraries);if(request.pythonLibraries!==undefined)response.environmentId=PythonLibraries.environment(libraries);
      var ids=new Set();request.tests.forEach(function(t){
        if(!t||typeof t.id!=='string'||ids.has(t.id)||typeof t.stdin!=='string'||encoder.encode(t.stdin).length>16384)throw new Error('Python 测试点格式不支持或输入超限');
        OutputComparisons.validateTest(t);
        if(t.fileProtocol===4&&request.pythonLibraries===undefined)throw new Error('新版文件协议需要显式Python库声明，请使用版本5题包');
        var files=StudyPackSchema.testFiles(t.inputFiles,t.expectedFiles,'python',t.fileProtocol,t.windowsPaths);
        if(t.fileProtocol>=2&&!files.inputFiles&&!files.outputFiles)throw new Error('文件协议2需要输入或输出文件');
        if(t.checkStdout!==undefined&&(!(t.fileProtocol>=2)||typeof t.checkStdout!=='boolean'||!files.outputFiles))throw new Error('同时核对标准输出仅支持版本2或3输出文件用例');
        if(t.checkStdout===true&&(typeof t.expected!=='string'||encoder.encode(t.expected).length>65536))throw new Error('同时核对标准输出需要有效的预期文本');
        if(t.checkStdout===true&&t.expectedAlternatives!==undefined&&(!Array.isArray(t.expectedAlternatives)||t.expectedAlternatives.length<1||t.expectedAlternatives.length>3||t.expectedAlternatives.some(function(v){return typeof v!=='string'||encoder.encode(v).length>65536;})))throw new Error('候选标准输出格式或数量无效');
        PythonLibraries.databaseChecks(t.databaseChecks,files.outputFiles,libraries,t.fileProtocol);
        ids.add(t.id);
      });
      for(var test of request.tests){
        if(task.cancelled||task.token!==requestEpoch)throw aborted();
        var result=await runOne(request.code,test,task,libraries);
        if(request.kind==='submit'&&test.databaseChecks&&result.status==='completed'&&result.exitCode===0)result=await inspectDatabases(test,result,task);
        if(task.cancelled||result.status==='cancelled')throw aborted();
        if(result.status==='syntax_error'){response.status='compile_error';response.diagnostics=result.stderr||'Python 语法错误';response.cases=[];break;}
        if(result.status==='tool_error'){response.status='tool_error';response.diagnostics=result.diagnostics||'Python 运行环境异常';response.cases=[];break;}
        response.cases.push(result);
      }
      return response;
    }catch(error){if(error.name==='AbortError'||task.cancelled||task.token!==requestEpoch)throw aborted();response.status='tool_error';response.diagnostics=error.message;response.cases=[];return response;}
    finally{if(signal)signal.removeEventListener('abort',abort);if(activeRequest===task)activeRequest=null;}
  }
  window.addEventListener('pagehide',function(){dispose();if(workerURL){URL.revokeObjectURL(workerURL);workerURL=null;}});
  return {execute:execute,prepare:prepare,preparePaper:preparePaper,readyFor:readyFor,cancel:cancel,dispose:dispose,state:state};
})();
