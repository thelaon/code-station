/* Bridge the existing C correction rubric to Clang; Python retains its own rubric. */
(function(){
 'use strict';
 var jobs=new Map(),sequence=0;
 function aborted(){var e=new Error('任务已停止');e.name='AbortError';return e;}
 async function ask(msg,budget,onTick){
  if(msg.type!=='judge')throw new Error('Clang改错入口不支持此请求');
  var id='clang-fix-'+(++sequence),controller=new AbortController(),started=Date.now();
  var mode=window.CEnvironment?CEnvironment.current().mode:'legacy';var encoding=msg.q&&msg.q.quirks&&msg.q.quirks.executionEncoding||(/^(?:2016-[CD]卷#x2|2016-[CD]卷 第2问 第2题)$/.test(msg.q.key||msg.q.id||'')?'gbk':'utf-8');
  jobs.set(id,controller);var timer=setTimeout(function(){controller.abort();},budget||120000);
  function live(){if(controller.signal.aborted)throw aborted();}
  async function execute(code,kind,stdin){
   live();var result=await CQuizClangRuntime.execute({protocol:1,requestId:id,language:'c',languageMode:mode,encoding:encoding,kind:kind,code:code,tests:[{id:'one',stdin:stdin||''}]},{signal:controller.signal});live();
   if(result.status==='tool_error'&&/任务已停止/.test(result.diagnostics||'')){controller.abort();live();}if(result.status==='tool_error')throw new Error(result.diagnostics||'Clang运行环境异常');
   return result;
  }
  var env={engine:'clang',compile:async function(code){
   if(onTick)onTick('正在使用Clang编译……');var r=await execute(code,'compile-only','');
   return {ok:r.status==='completed',diagnostics:r.diagnostics||'',artifact:r.status==='completed'?{code:code}:null,executionEncoding:encoding};
  },run:async function(artifact,opts){
   if(onTick)onTick('正在运行测试点……');var r=await execute(artifact.code,'run',opts.stdin),c=r.cases[0];
   if(!c)throw new Error(r.diagnostics||'运行结果缺失');
   return {stdout:c.stdout,stderr:c.stderr,rc:c.exitCode,ms:c.ms,aborted:c.status==='timeout',error:c.status==='runtime_error'||c.fileFlushFailed?'程序运行异常或文件写入失败':c.status==='completed'?'':c.status,errorInfo:null};
  }};
  try{
   var result;
   if(!msg.runOnly)result=await JudgeEngine.judge(msg.q,msg.studentSrc,env,{timeoutMs:msg.timeoutMs,preset:msg.preset});
   else{
    var comp=await env.compile(msg.studentSrc),tests=msg.q.tests||[],cases=[],custom=null;
    var L2={ok:comp.ok,diagnostics:comp.diagnostics,verdict:comp.ok?'ok':'compile',reason:comp.ok?'':'编译未通过',items:[],executionEncoding:encoding};
    if(comp.ok){
     if(msg.stdin!=null)custom=Object.assign({stdin:String(msg.stdin)},await env.run(comp.artifact,{stdin:String(msg.stdin)}));
     else for(var t of tests){var run=await env.run(comp.artifact,{stdin:t.stdin||''});cases.push(Object.assign({},run,{stdin:t.stdin||'',expect:t.expect,actual:run.stdout,pass:!run.aborted&&!run.error&&String(run.stdout).replace(/\r\n/g,'\n').replace(/\s+$/,'')===String(t.expect==null?'':t.expect).replace(/\r\n/g,'\n').replace(/\s+$/,'')}));}
    }
    var passed=cases.filter(function(c){return c.pass;}).length;
    result={runOnly:true,L2:L2,L3:{available:comp.ok&&(!!custom||tests.length>0),allPassed:custom?!custom.aborted&&!custom.error:tests.length>0&&passed===tests.length,passed:passed,total:custom?0:tests.length,cases:cases,custom:custom,toolLimited:false,reason:comp.ok?'':'编译未通过',runTimeoutMs:msg.timeoutMs}};
   }
   live();result.engine='clang';result.languageMode=mode;return {result:result,ms:Date.now()-started,killed:false};
  }finally{clearTimeout(timer);jobs.delete(id);}
 }
 function cancelAll(){jobs.forEach(function(c){c.abort();});}
 window.addEventListener('pagehide',cancelAll);
 window.ClangFixJudge={ask:ask,cancelAll:cancelAll,state:function(){return {ready:true,hasWorker:false,err:null,pending:jobs.size,engine:'clang'};}};
})();
