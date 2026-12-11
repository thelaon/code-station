/* Human decisions are separate from interpreter execution results. */
var ManualReviewRules=(function(){
  'use strict';
  var encoder=new TextEncoder(),causes=['reference_invalid','conflict','inconsistent_reference'];
  var common=['version','kind','language','scoringId','environmentId','rubricId','answer','binding','cause','diagnostics','at'];
  var extra=['grading','units','credited','partsTotal','good','reviewer','reason','reviewedAt','message'];
  function enabled(q){return !!q&&q.language==='python'&&q.grading==='parts'&&q.manualReview===true&&typeof q.scoringId==='string'&&/^py-v[78]:/.test(q.scoringId)&&typeof q.rubricId==='string';}
  function ids(q){return q.blankNums||q.faults.map(function(f){return f.line;});}
  function clip(s){var a=encoder.encode(String(s));return a.length<=4096?String(s):new TextDecoder().decode(a.subarray(0,4093),{stream:true})+'…';}
  function answer(q,v){
    if(q.blankNums){if(!v||typeof v!=='object'||Array.isArray(v))throw Error('填空答案格式无效');var out={};ids(q).forEach(function(n){var s=v[n]===undefined?'':v[n];if(typeof s!=='string'||s.length>1000)throw Error('填空答案超限');out[n]=s;});return out;}
    if(typeof v!=='string'||encoder.encode(v).length>65536)throw Error('改错代码无效或超限');return v;
  }
  function binding(q,v){var schema=typeof StudyPackSchema!=='undefined'?StudyPackSchema:require('./_study_pack_schema.js');return 'manual-v1:'+schema.fingerprint(JSON.stringify([q.scoringId,q.environmentId,q.rubricId,answer(q,v)]));}
  function eligible(q,e){return enabled(q)&&e&&e.name==='ExerciseReviewError'&&causes.includes(e.reviewCode);}
  function pending(q,v,e){if(!eligible(q,e))throw Error('当前情况不能录入人工分数');v=answer(q,v);return {version:1,kind:'pending',language:'python',scoringId:q.scoringId,environmentId:q.environmentId,rubricId:q.rubricId,answer:v,binding:binding(q,v),cause:e.reviewCode,diagnostics:clip(e.message+(e.reviewDetail?'\n'+e.reviewDetail:'')),at:Date.now()};}
  function message(r){return clip('人工复核：'+r.credited+' / '+r.partsTotal+' 部分给分\n复核人：'+r.reviewer+'\n依据：'+r.reason+'\n原自动检查：'+r.diagnostics);}
  function valid(q,r,v){try{
    if(!enabled(q)||!r||typeof r!=='object'||Array.isArray(r)||!['pending','reviewed'].includes(r.kind))return false;
    var keys=common.concat(r.kind==='reviewed'?extra:[]);if(Object.keys(r).length!==keys.length||Object.keys(r).some(function(k){return !keys.includes(k);}))return false;
    if(r.version!==1||r.language!=='python'||r.scoringId!==q.scoringId||r.environmentId!==q.environmentId||r.rubricId!==q.rubricId||!causes.includes(r.cause)||typeof r.diagnostics!=='string'||encoder.encode(r.diagnostics).length>4096||!Number.isSafeInteger(r.at)||r.at<0)return false;
    if(JSON.stringify(answer(q,r.answer))!==JSON.stringify(r.answer)||r.binding!==binding(q,r.answer)||v!==undefined&&JSON.stringify(answer(q,v))!==JSON.stringify(r.answer))return false;
    if(r.kind==='pending')return true;
    var n=ids(q).length;
    return r.grading==='manual'&&Array.isArray(r.units)&&r.units.length===n&&r.units.every(function(x){return typeof x==='boolean';})&&r.partsTotal===n&&r.credited===r.units.filter(Boolean).length&&r.good===(r.credited===n)&&typeof r.reviewer==='string'&&!!r.reviewer.trim()&&r.reviewer.length<=120&&!/[\r\n]/.test(r.reviewer)&&typeof r.reason==='string'&&!!r.reason.trim()&&r.reason.length<=2000&&encoder.encode(r.reason).length<=4096&&Number.isSafeInteger(r.reviewedAt)&&r.reviewedAt>=0&&r.message===message(r);
  }catch(e){return false;}}
  function decide(q,p,input){
    if(!valid(q,p)||p.kind!=='pending')throw Error('待复核记录已失效');
    var r=Object.assign({},p,{kind:'reviewed',grading:'manual',units:input.units,partsTotal:ids(q).length,credited:Array.isArray(input.units)?input.units.filter(function(v){return v===true;}).length:0,reviewer:typeof input.reviewer==='string'?input.reviewer.trim():input.reviewer,reason:typeof input.reason==='string'?input.reason.trim():input.reason,reviewedAt:Date.now()});r.good=r.credited===r.partsTotal;r.message=message(r);
    if(!valid(q,r))throw Error('请填写复核人、依据，并明确选择每一部分是否给分');return r;
  }
  return {enabled:enabled,ids:ids,answer:answer,binding:binding,eligible:eligible,pending:pending,valid:valid,decide:decide};
})();
if(typeof module==='object'&&module.exports)module.exports=ManualReviewRules;

var ManualReview=(function(){
  function store(s,copy,message){if(!save(LSKEY.session,copy)){save(LSKEY.session,s);throw Error(message);}}
  function value(s,o,q){var num=o.blank?'b'+String(o.num).replace(/^b/,''):o.fix?'x'+String(o.num).replace(/^x/,''):o.num,k=qid(o.pid,num);return o.blank?(s.bans||{})[k]||{}:s.exam?s.exam.codes[fxid(o.pid,o.num)]:((s.exerciseReviews||{})[k]||(s.exerciseReviewPending||{})[k]||{}).answer;}
  function queue(s,o,q,v,e){var r=ManualReviewRules.pending(q,v,e),copy=JSON.parse(JSON.stringify(s));copy.exerciseReviewPending=copy.exerciseReviewPending||{};copy.exerciseReviewPending[qid(o.pid,o.num)]=r;store(s,copy,'待复核答卷未能保存，请先导出备份');s.exerciseReviewPending=copy.exerciseReviewPending;return r;}
  function has(s){return !!s&&(['exerciseReviewPending','exerciseReviews'].some(function(k){return s[k]&&Object.keys(s[k]).length;})||Object.values(s.exerciseResults||{}).some(function(r){return r&&r.grading==='manual';}));}
  function mount(s,o,q,main){
    var key=qid(o.pid,o.num),pending=(s.exerciseReviewPending||{})[key];if(!pending||s.done)return;
    var box=el('section','card manual-review'),status=el('p','note');box.appendChild(el('h3',null,'人工复核'));
    if(!ManualReviewRules.valid(q,pending,value(s,o,q))){box.appendChild(el('p','warn','待复核记录与当前答案或评分规则不一致，未录分。请保留备份并复核题包。'));main.appendChild(box);return;}
    box.appendChild(el('p','note','答卷已锁定。请审阅原答案并逐项决定给分，人工决定另行记录，不代表自动测试通过。'));box.appendChild(el('pre','pack-text',pending.diagnostics));
    box.appendChild(el('h4',null,q.stem||'待复核题目'));
    box.appendChild(el('p','note','每部分 '+fmtScore(q.blankNums?q.per:fixPer(q))+' 分；仅按原题各部分均分规则录入。'));
    box.appendChild(el('h4',null,'锁定的原作答'));box.appendChild(el('pre','pack-text manual-answer',PythonPartRules.plan(q,pending.answer).wholeCode));
    box.appendChild(el('h4',null,'原自动验证的参考程序'));box.appendChild(el('pre','pack-text',PythonPartRules.plan(q,pending.answer).referenceCode));
    function field(label,multi){var wrap=el('label',null,label),input=el(multi?'textarea':'input');input.setAttribute('aria-label',label);input.maxLength=multi?2000:120;wrap.appendChild(input);box.appendChild(wrap);return input;}
    var reviewer=field('复核人'),reason=field('复核依据',true),units=new Array(ManualReviewRules.ids(q).length).fill(null);
    ManualReviewRules.ids(q).forEach(function(n,i){var group=el('fieldset');group.appendChild(el('legend',null,(q.blankNums?'第'+n+'空':'第'+n+'行')));[true,false].forEach(function(good){var name=(q.blankNums?'第'+n+'空':'第'+n+'行')+'：'+(good?'给分':'不给分'),label=el('label',null,name),radio=el('input');radio.type='radio';radio.name='manual-'+key+'-'+i;radio.setAttribute('aria-label',name);radio.onchange=function(){units[i]=good;};label.appendChild(radio);group.appendChild(label);});box.appendChild(group);});
    box.appendChild(status);var submit=btn('保存复核并继续批改',async function(){
      if(SESSION!==s||s.done||EXAM_GRADING===s)return;submit.disabled=true;
      try{
        if((s.exerciseReviewPending||{})[key]!==pending)throw Error('复核任务已变化');
        if(!ManualReviewRules.valid(q,pending,value(s,o,q)))throw Error('待复核记录与当前答案或评分规则不一致');
        var r=ManualReviewRules.decide(q,pending,{reviewer:reviewer.value,reason:reason.value,units:units.slice()}),copy=JSON.parse(JSON.stringify(s));copy.exerciseReviews=copy.exerciseReviews||{};copy.exerciseReviews[key]=r;delete copy.exerciseReviewPending[key];
        if(s.kind!=='exam'){
          copy.snap=copy.snap||{};if(copy.snap[key]===undefined)copy.snap[key]=snapOf(key);copy.exerciseResults=copy.exerciseResults||{};copy.exerciseResults[key]=r;
          if(o.blank){copy.bsnap=copy.bsnap||{};copy.bsnap[key]=r.credited;}else{copy.fix=copy.fix||{};copy.fix[fxid(o.pid,o.num)]=PythonExercises.fixRecord(q,r);}
        }
        store(s,copy,'保存失败，人工分数未录入');
        ['exerciseReviews','exerciseReviewPending','snap','exerciseResults','bsnap','fix'].forEach(function(k){if(copy[k]!==undefined)s[k]=copy[k];});
        if(s.kind==='exam')await finishExam('manual');else{scheduleAfter(o.pid,o.num,r.good);bumpDaily();renderPractice();}
      }catch(e){status.textContent=e.message;}finally{submit.disabled=false;}
    },true);box.appendChild(submit);
    box.appendChild(btn(s.kind==='exam'?'重试自动判分':'取消复核并编辑',function(){if(SESSION!==s||s.done)return;var copy=JSON.parse(JSON.stringify(s));delete copy.exerciseReviewPending[key];try{store(s,copy,'保存失败，答卷已保留');}catch(e){status.textContent=e.message;return;}s.exerciseReviewPending=copy.exerciseReviewPending;if(s.kind==='exam')finishExam('manual');else renderPractice();}));main.appendChild(box);
  }
  return {value:value,queue:queue,has:has,mount:mount};
})();
if(typeof window==='object'&&window.__CQUIZ_TEST__)window.__manualReviewForTest={rules:ManualReviewRules,value:ManualReview.value};
