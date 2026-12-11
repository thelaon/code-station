/* Explicit partial credit, using the same isolated Python runner as program grading. */
var PythonPartRules=(function(){
  'use strict';
  var encoder=new TextEncoder();
  function lines(s){return String(s).replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n');}
  function strip(s){return s.replace(/#\s*\*{3,}\s*$/,'').trimEnd();}
  function plan(q,value){
    var blank=!!q.blankNums,units=[],globalErrors=[],referenceCode,wholeCode;
    if(blank){
      var answers=value&&typeof value==='object'?value:{},refs={};q.blankNums.forEach(function(n,i){refs[n]=q.answers[i][0];});
      function assemble(values){return q.code.replace(/___(\d+)___/g,function(marker,n){return typeof values[n]==='string'?values[n]:marker;});}
      referenceCode=assemble(refs);wholeCode=assemble(answers);
      units=q.blankNums.map(function(n){var v=answers[n],valid=typeof v==='string'&&!!v.trim()&&v.length<=1000&&!/[\r\n]/.test(v);return {id:n,valid:valid,note:valid?'':'须填写非空、最多1000字符的单行代码',code:valid?assemble(Object.assign({},refs,{[n]:v})):null};});
    }else{
      var original=lines(q.code),student=lines(typeof value==='string'?value:''),ref=original.slice(),allowed=new Set(q.faults.map(function(f){return f.line;}));
      if(original.length!==student.length)globalErrors.push('须保持原程序行数，不增删行');
      original.forEach(function(line,i){if(!allowed.has(i+1)&&student[i]!==line)globalErrors.push('第'+(i+1)+'行不在允许修改范围内');});
      q.faults.forEach(function(f){ref[f.line-1]=f.fixed+(q.requireMarker&&!/#\s*\*{3,}\s*$/.test(f.fixed)?' #****':'');});
      referenceCode=ref.join('\n');wholeCode=typeof value==='string'?value:'';
      units=q.faults.map(function(f){var v=student[f.line-1],note='';if(v===undefined||strip(v)===strip(f.original))note='未修改该错行';else if(q.requireMarker&&!/#\s*\*{3,}\s*$/.test(v))note='缺少行末 #**** 修改标记';var candidate=ref.slice();candidate[f.line-1]=v;return {id:f.line,valid:!note,note:note,code:!note?candidate.join('\n'):null};});
    }
    if(encoder.encode(wholeCode).length>65536)globalErrors.push('组装后的代码超过64KiB');
    units.forEach(function(u){if(u.code&&encoder.encode(u.code).length>65536){u.valid=false;u.note='补齐后的验证程序超过64KiB';u.code=null;}});
    return {referenceCode:referenceCode,wholeCode:wholeCode,units:units,globalErrors:globalErrors};
  }
  function validResult(q,r){
    var ids=q.blankNums||q.faults.map(function(f){return f.line;});
    if(!r||!PythonLibraries.validRecord(q,r)||r.language!=='python'||r.grading!=='parts'||r.gradingVersion!==1||r.rubricId!==q.rubricId||typeof r.good!=='boolean'||typeof r.executed!=='boolean'||typeof r.referenceVerified!=='boolean'||r.total!==q.tests.length||!Number.isInteger(r.passed)||r.passed<0||r.passed>r.total||!r.executed&&r.passed!==0||r.partsTotal!==ids.length||!Array.isArray(r.partResults)||r.partResults.length!==ids.length||!Number.isInteger(r.credited)||r.credited<0||r.credited>ids.length||!Number.isInteger(r.evaluations)||r.evaluations<0||r.evaluations>24||typeof r.message!=='string'||encoder.encode(r.message).length>4096)return false;
    for(var i=0;i<ids.length;i++){
      var p=r.partResults[i];if(!p||p.id!==ids[i]||typeof p.good!=='boolean'||!['whole','reference','rule'].includes(p.basis)||typeof p.note!=='string'||p.note.length>200||p.good&&(!r.referenceVerified||p.basis==='rule')||p.basis==='whole'&&(!p.good||!r.good))return false;
    }
    return r.credited===r.partResults.filter(function(p){return p.good;}).length&&r.good===(r.credited===ids.length)&&(!r.good||r.executed&&r.passed===r.total);
  }
  return {plan:plan,validResult:validResult};
})();
if(typeof module==='object'&&module.exports)module.exports=PythonPartRules;

var PythonParts=(function(){
  'use strict';
  var controllers=new Map(),proofs=new Map(),sequence=0,stats={hits:0,misses:0};
  function review(message,code,detail){var e=new Error(message);e.name='ExerciseReviewError';e.reviewCode=code||'other';e.reviewDetail=detail||'';return e;}
  function cancel(id){var c=controllers.get(id);if(c)c.abort();}
  async function proofKey(q,reference){
    if(typeof crypto==='undefined'||!crypto.subtle)return null;
    var bytes=new TextEncoder().encode(JSON.stringify(['parts-v1','CPython3.13.2',q.rubricId,reference,q.tests]));
    var digest=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(digest),function(v){return v.toString(16).padStart(2,'0');}).join('');
  }
  async function judge(q,value,id,runCode){
    id=id||'parts-'+(++sequence);
    var controller=new AbortController(),expired=false,timer=setTimeout(function(){expired=true;controller.abort();},120000),signal=controller.signal;
    controllers.set(id,controller);
    function check(){if(signal.aborted)throw new DOMException('运行已停止','AbortError');}
    var plan=PythonPartRules.plan(q,value),n=plan.units.length,evaluations=0,memo=new Map(),reference;
    var report={language:'python',runtime:'Pyodide 0.29.3 / CPython 3.13.2',grading:'parts',gradingVersion:1,rubricId:q.rubricId,good:false,passed:0,total:q.tests.length,executed:false,referenceVerified:false,credited:0,partsTotal:n,partResults:[],evaluations:0,at:Date.now(),message:''};
    PythonLibraries.stamp(q,report);
    async function verify(code,fresh){
      check();if(!fresh&&memo.has(code))return memo.get(code);
      if(q.structureRule){var structure=await PythonStructure.inspect(q,code,plan.referenceCode,id,signal);check();if(structure.kind!=='pass')return {good:false,passed:0,message:structure.message,attempted:0};}
      var result={good:true,passed:0,message:'',attempted:0};
      for(var t of q.tests){
        check();if(evaluations>=24)throw review('本题超过部分分的验证次数限制，请复核题包');evaluations++;result.attempted++;
        var r=await runCode(Object.assign({},q,{tests:[t]}),code,'submit','',id,signal);check();
        if(!r.good){result.good=false;result.message=r.message;break;}result.passed++;
      }
      memo.set(code,result);return result;
    }
    function finish(message){
      report.credited=report.partResults.filter(function(p){return p.good;}).length;report.good=report.credited===n;report.evaluations=evaluations;
      report.message=PythonExerciseRules.clip(report.partResults.map(function(p){return (q.blankNums?'第'+p.id+'空':'第'+p.id+'行')+'：'+(p.good?'通过':'未通过')+(p.note?' · '+p.note:'');}).join('\n')+(message?'\n\n'+message:''));
      return report;
    }
    try{
      if(!n||n>8||!q.tests.length||q.tests.length>8||(n+2)*q.tests.length>24||typeof q.rubricId!=='string')throw review('部分分题包的规模或评分版本不符合要求');
      if(q.structureRule){var structure=await PythonStructure.inspect(q,plan.wholeCode,plan.referenceCode,id,signal);check();if(structure.kind==='rule_fail'){report.partResults=plan.units.map(function(u){return {id:u.id,good:false,basis:'rule',note:'AST语句布局不符'};});return finish(structure.message+'；学生程序未运行，0分');}}
      var key=await proofKey(q,plan.referenceCode);check();
      if(key&&proofs.has(key)){stats.hits++;reference={good:true,passed:q.tests.length};proofs.delete(key);proofs.set(key,true);}
      else{stats.misses++;reference=await verify(plan.referenceCode,false);if(!reference.good)throw review('题包参考程序未通过测试，请复核参考答案和预期结果；本次未计分','reference_invalid',reference.message);if(key){proofs.set(key,true);if(proofs.size>8)proofs.delete(proofs.keys().next().value);}}
      report.referenceVerified=true;
      if(plan.globalErrors.length){report.partResults=plan.units.map(function(u){return {id:u.id,good:false,basis:'rule',note:'修改范围或代码容量不符合要求'};});return finish('学生程序未运行：'+plan.globalErrors.join('；'));}
      var whole=null;
      if(plan.units.every(function(u){return u.valid;})){
        whole=await verify(plan.wholeCode,true);report.executed=true;report.passed=whole.passed;
        if(whole.good){report.partResults=plan.units.map(function(u){return {id:u.id,good:true,basis:'whole',note:''};});return finish('完整程序通过全部用例。');}
        if(plan.wholeCode===plan.referenceCode){if(key)proofs.delete(key);throw review('同一参考程序出现不一致结果，请复核用例的确定性；本次未计分','inconsistent_reference',whole.message);}
      }
      for(var u of plan.units){
        check();if(!u.valid){report.partResults.push({id:u.id,good:false,basis:'rule',note:u.note});continue;}
        var r=u.code===plan.referenceCode?reference:await verify(u.code,false);
        report.partResults.push({id:u.id,good:r.good,basis:'reference',note:r.good?'其他部分补齐后通过':'其他部分补齐后仍未通过'});
      }
      if(report.partResults.every(function(p){return p.good;}))throw review('逐项验证与完整程序结果有冲突，需要复核；本次未自动计分','conflict',whole&&whole.message);
      return finish(whole?'完整程序未通过：\n'+whole.message:'未执行未填完整或缺少标记的整段程序；其余部分已单独验证。');
    }catch(e){if(expired)throw review('本题部分分验证已超过120秒，未计分；请复核测试点规模或稍后重试');throw e;}
    finally{clearTimeout(timer);controllers.delete(id);}
  }
  if(typeof window!=='undefined'&&window.__CQUIZ_TEST__)window.__pythonParts={rules:PythonPartRules,stats:function(){return Object.assign({cached:proofs.size,active:controllers.size},stats);},reset:function(){proofs.clear();stats.hits=stats.misses=0;}};
  return {judge:judge,cancel:cancel};
})();
