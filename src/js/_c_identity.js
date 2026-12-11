/* New exams freeze the C environment; older unfinished exams retain TCC. */
(function(){
 'use strict';var key='cqframe.clang.c-mode.v1',mode='legacy';
 try{var saved=localStorage.getItem(key);if(saved==='c99')mode=saved;}catch(e){}
 function selected(){return {engine:'clang',version:'22.1.8',mode:mode};}
 function current(){
  if(typeof SESSION!=='undefined'&&SESSION&&SESSION.kind==='exam'&&SESSION.exam)return SESSION.exam.cEnvironment||{engine:'tcc',version:'v0.4.1',mode:'legacy'};
  return selected();
 }
 window.CEnvironment={current:current,selected:selected};
 var originalGo=go;go=function(){ClangFixJudge.cancelAll();CQuizClangRuntime.cancelPreviews();return originalGo.apply(this,arguments);};
 var originalRender=renderPractice;renderPractice=function(){ClangFixJudge.cancelAll();CQuizClangRuntime.cancelPreviews();return originalRender.apply(this,arguments);};
 function install(){
  var host=document.querySelector('.header-tools');if(!host)return;
  var label=document.createElement('label');label.textContent='C 模式 ';var control=document.createElement('select');control.id='cq-c-mode';control.setAttribute('aria-label','C语言模式');
  [['legacy','旧题兼容（GNU99）'],['c99','C99']].forEach(function(item){var option=document.createElement('option');option.value=item[0];option.textContent=item[1];control.appendChild(option);});
  control.value=mode;control.addEventListener('change',function(){
   if(typeof SESSION!=='undefined'&&SESSION&&SESSION.kind==='exam'&&!SESSION.done){control.value=mode;alert('本场试卷的C模式已固定，完成或放弃后再切换。');return;}
   ClangFixJudge.cancelAll();CQuizClangRuntime.shutdown();mode=control.value;try{localStorage.setItem(key,mode);}catch(e){}
  });label.appendChild(control);host.appendChild(label);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
