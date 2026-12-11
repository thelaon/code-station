/* Language routing and Python paper preparation for the local development mainline. */
(function(){
  'use strict';
  var c=CQuizProgrammingRuntime,requestC=c.execute,cancelC=c.cancel;
  function execute(request,context){
    var language=request.language===undefined?'c':request.language;
    if(language==='python')return CQuizPythonRuntime.execute(request,context);
    if(language==='c'){var identity=window.CEnvironment?CEnvironment.current():{engine:'clang',mode:'legacy'};var runner=identity.engine==='tcc'?CQuizTccRuntime:{execute:requestC};return runner.execute(Object.assign({},request,{languageMode:request.languageMode||identity.mode}),context);}
    return Promise.resolve({protocol:1,requestId:request.requestId,status:'tool_error',diagnostics:'不支持此语言：'+language,cases:[]});
  }
  function cancel(id){CQuizTccRuntime.cancel(id);CQuizPythonRuntime.cancel(id);return cancelC(id);}
  c.execute=execute;c.cancel=cancel;
  var adapter={protocol:1,name:'C / Python 本机离线运行',responseWaitMs:120000,execute:execute,cancel:cancel};
  c.adapter=adapter;
  ProgrammingPage.connect(adapter);
  if(window.__CQUIZ_TEST__)window.__pythonIntegration={runtime:CQuizPythonRuntime,execute:execute,cancel:cancel};
  var pending=null,sequence=0;
  function cancelOpening(){sequence++;if(pending){pending.remove();pending=null;CQuizPythonRuntime.dispose();}}
  var originalGo=go;
  go=function(v){
    PythonExercises.leave();
    if(pending)cancelOpening();
    var result=originalGo(v);
    if(VIEW!=='practice')CQuizPythonRuntime.dispose();
    return result;
  };
  function hasPython(pid){return programQuestions(pid).some(function(q){return q.language==='python';})||((BPMAP[pid]||{}).questions||[]).some(function(q){return q.language==='python';})||(FXBY[pid]||[]).some(function(q){return q.language==='python';});}
  function configurations(pid){
    var qs=programQuestions(pid).concat((BPMAP[pid]||{}).questions||[],FXBY[pid]||[]),configs=[];
    qs.filter(function(q){return q.language==='python';}).forEach(function(q){var l=PythonLibraries.normalize(q.pythonLibraries);if(!configs.some(function(x){return JSON.stringify(x)===JSON.stringify(l);}))configs.push(l);});return configs;
  }
  function wrap(original){return function(pid){
    var args=arguments,self=this;
    if(!hasPython(pid)){cancelOpening();CQuizPythonRuntime.dispose();return original.apply(self,args);}
    if(isExam()&&!SESSION.done)return original.apply(self,args);
    var configs=configurations(pid);if(CQuizPythonRuntime.readyFor(configs))return original.apply(self,args);
    cancelOpening();var token=sequence;
    var cover=document.createElement('div');cover.setAttribute('role','dialog');cover.setAttribute('aria-label','准备 Python 试卷');
    cover.style.cssText='position:fixed;inset:0;background:#102134dd;z-index:99999;display:grid;place-items:center';
    var card=document.createElement('section');card.className='card';card.style.cssText='max-width:440px;padding:28px;color:#16263b;background:white';
    var text=document.createElement('p');text.textContent='正在准备 Python，完成后进入试卷。考试计时尚未开始。';card.appendChild(text);
    var stop=document.createElement('button');stop.textContent='取消打开';stop.onclick=cancelOpening;card.appendChild(stop);cover.appendChild(card);document.body.appendChild(cover);pending=cover;
    return CQuizPythonRuntime.preparePaper(configs).then(function(){
      if(token!==sequence)return;
      cover.remove();pending=null;
      return original.apply(self,args);
    }).catch(function(error){
      if(token!==sequence)return;
      text.textContent='Python 准备失败：'+error.message+'。可取消后重新打开试卷。';stop.textContent='返回';
    });
  };}
  startExam=wrap(startExam);startDeferredPaper=wrap(startDeferredPaper);startFullPaper=wrap(startFullPaper);startProgramPaper=wrap(startProgramPaper);
  startFixPaper=wrap(startFixPaper);startBlankPaper=wrap(startBlankPaper);
  var originalQuestion=startQuestion;
  startQuestion=function(o){var args=arguments;return wrap(function(){return originalQuestion.apply(null,args);})(o.pid);};
  function wrapLibrary(original){return function(){var args=arguments,paper=homePapers().find(function(p){return hasPython(p.id);});if(!paper)return original.apply(null,args);return wrap(function(){return original.apply(null,args);})(paper.id);};}
  startFixRandom=wrapLibrary(startFixRandom);startBlanksRandom=wrapLibrary(startBlanksRandom);startWrong=wrapLibrary(startWrong);startReview=wrapLibrary(startReview);
  var originalLibrary=startProgramLibrary;
  startProgramLibrary=function(){
    var paper=homePapers().find(function(p){return hasPython(p.id);});
    if(!paper)return originalLibrary();
    return wrap(function(){return originalLibrary();})(paper.id);
  };
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&pending)cancelOpening();});
  document.title='代码航站 '+APP_VERSION;
  document.querySelectorAll('header h1 small').forEach(function(node){node.textContent=APP_VERSION+' · 本机离线练习';});
})();
