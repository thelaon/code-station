/* Application-owned Python exercise rules. C's answer and fault engines stay separate. */
var PythonExerciseRules=(function(){
  'use strict';
  var encoder=new TextEncoder();
  function sourceLines(code){return code.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n');}
  function withoutMarker(line){return line.replace(/#\s*\*{3,}\s*$/,'').trimEnd();}
  function prepare(q,value){
    var errors=[],code='';
    if(q.blankNums){
      var answers=value&&typeof value==='object'?value:{};
      q.blankNums.forEach(function(n){var v=answers[n];if(typeof v!=='string'||!v.trim()||v.length>1000||/[\r\n]/.test(v))errors.push('第'+n+'空须填写不超过1000字符的单行代码。');});
      code=q.code.replace(/___(\d+)___/g,function(marker,n){return typeof answers[n]==='string'?answers[n]:marker;});
    }else{
      code=typeof value==='string'?value:'';
      var original=sourceLines(q.code),student=sourceLines(code),faults=new Map(q.faults.map(function(f){return [f.line,f];}));
      if(student.length!==original.length)errors.push('须保持原程序行数，不增删行。');
      original.forEach(function(line,i){
        var f=faults.get(i+1),candidate=student[i];
        if(!f){if(candidate!==line)errors.push('第'+(i+1)+'行不是允许修改的错行。');}
        else if(candidate===undefined||withoutMarker(candidate)===withoutMarker(line))errors.push('请修改第'+(i+1)+'行的错误。');
        else if(q.requireMarker&&!/#\s*\*{3,}\s*$/.test(candidate))errors.push('第'+(i+1)+'行末须加 #**** 修改标记。');
      });
    }
    if(encoder.encode(code).length>65536)errors.push('组装后的代码超过64KiB，未运行。');
    return {code:code,errors:errors};
  }
  function clip(text){var bytes=encoder.encode(String(text));return bytes.length<=4096?String(text):new TextDecoder().decode(bytes.subarray(0,4093),{stream:true})+'…';}
  return {prepare:prepare,clip:clip};
})();
if(typeof module==='object'&&module.exports)module.exports=PythonExerciseRules;

var PythonExercises=(function(){
  'use strict';
  var sequence=0,active=null,encoder=new TextEncoder(),runtime='Pyodide 0.29.3 / CPython 3.13.2';
  function question(o){var q=o.blank?findB(o.pid,Number(String(o.num).replace(/^b/,''))):o.fix?findF(o.pid,o.num):null;return q&&q.language==='python'?q:null;}
  function rule(q){if(q.grading==='parts')return 'Python · 满分 '+fmtScore(q.blankNums?q.total:fixScoreOf(q))+' 分 · '+(q.blankNums?'逐空':'逐处')+'运行判分，各部分均分';return 'Python · 满分 '+fmtScore(q.blankNums?q.total:fixScoreOf(q))+' 分 · 整题运行判分，全部用例通过得分';}
  function leave(){if(active){PythonParts.cancel(active);CQuizPythonRuntime.cancel(active);active=null;}}
  function credited(q,r){return r.grading==='manual'||r.grading==='parts'?r.credited:r.good?(q.blankNums?q.blankNums.length:q.errorCount):0;}
  function fixRecord(q,result){return {fixed:credited(q,result),total:q.errorCount,score:credited(q,result)*fixPer(q),language:'python',runtime:runtime,grading:result.grading,at:result.at};}
  async function judge(q,value,kind,stdin,id){if(q.grading==='parts'&&kind!=='run')return PythonParts.judge(q,value,id,runCode);return judgeProgram(q,value,kind,stdin,id);}
  async function judgeProgram(q,value,kind,stdin,id){
    var prepared=PythonExerciseRules.prepare(q,value),report={language:'python',runtime:runtime,grading:'program',good:false,passed:0,total:q.tests.length,executed:false,at:Date.now(),message:''};
    if(prepared.errors.length){PythonLibraries.stamp(q,report);report.message=PythonExerciseRules.clip('格式要求未满足，未运行：\n'+prepared.errors.join('\n'));return report;}
    if(kind!=='run'&&q.structureRule){var structure=await PythonStructure.inspect(q,prepared.code,PythonPartRules.plan(q,value).referenceCode,id);if(structure.kind!=='pass'){PythonLibraries.stamp(q,report);report.message=structure.message+'；学生程序未运行，0分';return report;}}
    return runCode(q,prepared.code,kind,stdin,id);
  }
  async function runCode(q,code,kind,stdin,id,signal){
    var report={language:'python',runtime:runtime,grading:q.grading||'program',good:false,passed:0,total:q.tests.length,executed:false,at:Date.now(),message:''};
    var request={protocol:1,requestId:id||'exercise-'+(++sequence),language:'python',pythonLibraries:q.pythonLibraries,kind:kind||'submit',code:code,
      tests:kind==='run'?[ProgrammingPage.previewTest(q,stdin||'')]:q.tests.map(ProgrammingPage.makeTest)};
    var response=await CQuizPythonRuntime.execute(request,{signal:signal}),result=ProgrammingPage.inspectResponse(request,response);
    if(result.status==='tool_error'||result.items.some(function(c){return c.kind==='tool_error';}))throw new Error(result.diagnostics||'Python 运行环境暂不可用');
    PythonLibraries.stamp(q,report);
    report.executed=true;report.passed=result.passed;report.total=result.total;report.good=kind!=='run'&&result.status==='completed'&&result.total>0&&result.passed===result.total;
    var names={pass:'通过',wrong_output:'输出不符',runtime_error:'运行异常',timeout:'超时',output_limit:'输出超限',run:'自测完成'};
    var text=result.status==='compile_error'?'Python 语法错误\n'+result.diagnostics:result.items.map(function(c){
      return c.id+'：'+(names[c.kind]||c.kind)+(c.stdout?'\n实际输出：\n'+c.stdout:'')+(c.stderr?'\n'+c.stderr:'')+
        (c.kind==='wrong_output'&&c.expected!==undefined?'\n预期文字：\n'+c.expected:'')+
        (kind==='run'?(c.outputFiles||[]).map(function(f){return '\n实际文件 '+f.name+'：\n'+ProgrammingPage.fileText(f);}).join(''):
          (c.expectedFiles||[]).map(function(f,i){var a=c.outputFiles[i],rule=(c.fileComparisons||[]).find(function(r){return r.file===f.name;});return '\n文件 '+f.name+'：'+((c.databaseResults||[]).some(function(db){return db.file===f.name;})?((c.databaseResults||[]).find(function(db){return db.file===f.name;}).good?'表数据符合':'表数据不符'):(a&&a.state==='present'&&(rule?OutputComparisons.fileMatch(a,f,rule):a.data===f.data)?'符合':'缺失或内容不符'));}).join(''));
    }).join('\n');
    report.message=PythonExerciseRules.clip(text);return report;
  }
  async function gradePaper(owner){
    var results={};
    for(var o of owner.order){
      var q=question(o);if(!q)continue;var k=qid(o.pid,o.num),value;
      if(o.blank){value=(owner.bans||{})[k]||{};if(!q.blankNums.some(function(n){return String(value[n]||'').trim();}))continue;}
      else{value=owner.exam.codes[fxid(o.pid,o.num)];if(value===undefined||value===q.code)continue;}
      var decision=(owner.exerciseReviews||{})[k];if(decision){if(!ManualReviewRules.valid(q,decision,value)||decision.kind!=='reviewed')throw new Error('人工复核记录与当前答案或规则不一致');results[k]=decision;continue;}
      try{results[k]=await judge(q,value,'submit');}catch(e){if(ManualReviewRules.eligible(q,e))ManualReview.queue(owner,o,q,value,e);throw e;}
    }
    return results;
  }
  function render(cur,q,exam){
    var owner=SESSION,key=qid(cur.pid,cur.num),record=(owner.exerciseResults||{})[key],blank=!!q.blankNums;
    var existing=blank?owner.bsnap&&owner.bsnap[key]!==undefined:owner.fix&&owner.fix[fxid(cur.pid,cur.num)];
    var pending=(owner.exerciseReviewPending||{})[key];var locked=!!pending||(exam?owner.done||timedExamAwaitingGrade(owner):!!existing||owner.done);
    var main=el('div','python-exercise'),side=el('div'),status=el('p','note'),output=el('pre','pack-text');
    main.appendChild(renderFigures(q,cur));if(q.stem)main.appendChild(renderStem(q.stem));main.appendChild(el('p','tip',rule(q)));if(q.structureRule)main.appendChild(el('p','note','AST结构要求：保持语句起始行及嵌套布局，不增删或移动语句；仍需通过功能测试。'));
    if(!blank)main.appendChild(el('p','note','允许修改第'+q.faults.map(function(f){return f.line;}).join('、')+'行；保留其他行及缩进，不增删行。'+(q.requireMarker?'每处修改行末加 #****。':'')));
    var answers=(owner.bans||{})[key]||{},code=null,inputs=[];
    function live(){return SESSION===owner&&VIEW==='practice'&&owner.order[owner.idx]&&qid(owner.order[owner.idx].pid,owner.order[owner.idx].num)===key;}
    function writable(){return live()&&!locked&&(!exam||examCanEdit());}
    function persist(){save(LSKEY.session,owner);refreshProgress();}
    if(blank){
      var box=el('div','codebox');box.tabIndex=0;box.setAttribute('role','region');box.setAttribute('aria-label','Python填空代码');
      q.code.split('\n').forEach(function(line){var row=el('span','ln'),last=0,re=/___(\d+)___/g,m;
        while((m=re.exec(line))){row.appendChild(document.createTextNode(line.slice(last,m.index)));
          (function(n){var input=el('input','blk');input.value=answers[n]||'';input.disabled=locked;input.setAttribute('aria-label','第'+n+'空');input.autocomplete='off';input.maxLength=1000;
            input.oninput=function(){if(!writable())return;answers[n]=input.value;inputs.filter(function(other){return other.n===n&&other.input!==input;}).forEach(function(other){other.input.value=input.value;});owner.bans=owner.bans||{};owner.bans[key]=answers;persist();};inputs.push({n:n,input:input});row.appendChild(input);
          })(Number(m[1]));last=m.index+m[0].length;}
        row.appendChild(document.createTextNode(line.slice(last)||' '));box.appendChild(row);
      });main.appendChild(box);
    }else{
      var draftKey='cqframe.fix.'+cur.pid+'.x'+q.num;
      code=el('textarea','program-code fix-ta');code.setAttribute('aria-label','Python改错代码');code.spellcheck=false;code.wrap='off';code.readOnly=locked;
      var saved=exam?owner.exam.codes[fxid(cur.pid,cur.num)]:localStorage.getItem(draftKey);code.value=pending?pending.answer:record&&record.grading==='manual'?record.answer:saved===undefined||saved===null?q.code:saved;
      code.oninput=function(){if(!writable())return;if(encoder.encode(code.value).length>65536){status.textContent='代码超过64KiB，未保存；请缩短。';return;}if(exam)owner.exam.codes[fxid(cur.pid,cur.num)]=code.value;else CQStorage.setRaw(draftKey,code.value);persist();};
      code.onkeydown=function(e){if(e.key==='Tab'&&writable()){e.preventDefault();var changed=ProgrammingPage.indent(code.value,code.selectionStart,code.selectionEnd,e.shiftKey);code.value=changed.text;code.setSelectionRange(changed.start,changed.end);code.oninput();}};main.appendChild(code);
    }
    function value(){return blank?answers:code.value;}
    main.appendChild(status);if(!exam)ManualReview.mount(owner,cur,q,main);
    if(record){
      var summary=record.grading==='manual'?'人工复核 · '+record.credited+' / '+record.partsTotal+' 部分给分 · '+fmtScore(credited(q,record)*(blank?q.per:fixPer(q)))+' 分':record.grading==='parts'?'通过 '+record.credited+' / '+record.partsTotal+' 部分 · '+fmtScore(credited(q,record)*(blank?q.per:fixPer(q)))+' 分':record.good?'程序验证通过 · 获得本题分数':'整题未通过 · 0 分';
      main.appendChild(el('p','answer-brief',summary));output.textContent=record.message;
      if(record.grading==='manual')ManualReviewRules.ids(q).forEach(function(n,i){main.appendChild(el('p','note',(blank?'第'+n+'空':'第'+n+'行')+'：人工'+(record.units[i]?'给分':'不给分')));});
      if(record.grading==='parts')record.partResults.forEach(function(p){main.appendChild(el('p','note',(blank?'第'+p.id+'空':'第'+p.id+'行')+'：'+(p.good?'通过':'未通过')+' · '+(p.basis==='whole'?'整题运行通过':p.basis==='reference'?'其余部分补齐后验证':p.note)));});
    }
    if(locked){
      if(pending)status.textContent='待人工复核，尚未计分。';
      else if(exam&&!owner.done)status.textContent='答卷已锁定，重试批改后查看成绩。';
      else{side.appendChild(el('h3',null,'参考写法'));side.appendChild(el('p','note','参考写法用于解释，不限制其他能通过测试的等价答案。'));
        if(blank)q.blankNums.forEach(function(n,i){side.appendChild(el('pre','pack-text','第'+n+'空：'+q.answers[i].join(' / ')));});
        else q.faults.forEach(function(f){side.appendChild(el('pre','pack-text','第'+f.line+'行：'+f.fixed+'\n'+f.reason));});
        if(!exam){main.appendChild(btn('撤销重做',function(){if(!live()||!confirm('撤销本次判分并恢复之前的复习记录？'))return;
          if(owner.snap&&owner.snap[key]!==undefined){restoreSnap(key,owner.snap[key]);delete owner.snap[key];}
          if(blank)delete owner.bsnap[key];else delete owner.fix[fxid(cur.pid,cur.num)];if(owner.exerciseResults)delete owner.exerciseResults[key];if(owner.exerciseReviews)delete owner.exerciseReviews[key];if(owner.exerciseReviewPending)delete owner.exerciseReviewPending[key];persist();renderPractice();}));}
      }
    }else{
      var input=el('textarea','program-stdin');input.rows=3;input.value=q.tests[0].stdin;input.setAttribute('aria-label','自测输入');main.appendChild(el('h4',null,'自测输入'));main.appendChild(input);
      var busy=false,run,submit,stop;
      async function act(kind){
        if(busy||!writable())return;if(encoder.encode(input.value).length>16384){status.textContent='自测输入最多16KiB。';return;}
        busy=true;run.disabled=true;if(submit)submit.disabled=true;stop.disabled=false;var id='exercise-ui-'+(++sequence);active=id;status.textContent=kind==='run'?'正在运行，自测不计分…':'正在核对程序…';
        inputs.forEach(function(v){v.input.disabled=true;});if(code)code.readOnly=true;input.disabled=true;
        try{var result=await judge(q,value(),kind,input.value,id);if(!live()||active!==id||exam&&!examCanEdit())return;output.textContent=result.message;
          if(kind==='submit'){
            owner.snap=owner.snap||{};if(owner.snap[key]===undefined)owner.snap[key]=snapOf(key);
            owner.exerciseResults=owner.exerciseResults||{};owner.exerciseResults[key]=result;
            if(blank){owner.bsnap=owner.bsnap||{};owner.bsnap[key]=credited(q,result);}
            else{owner.fix=owner.fix||{};owner.fix[fxid(cur.pid,cur.num)]=fixRecord(q,result);}
            scheduleAfter(cur.pid,cur.num,result.good);bumpDaily();persist();active=null;renderPractice();queueAutoNext(cur,result.good);return;
          }status.textContent='自测完成，未计分。';
        }catch(e){if(live()&&ManualReviewRules.eligible(q,e)){try{ManualReview.queue(owner,cur,q,value(),e);active=null;renderPractice();return;}catch(saveError){status.textContent=saveError.message;return;}}if(live())status.textContent=e.name==='AbortError'?'已停止，未计分。':e.name==='ExerciseReviewError'?'需要复核，未计分：'+e.message:'运行未完成，未计分：'+e.message;}
        finally{if(active===id)active=null;busy=false;run.disabled=false;if(submit)submit.disabled=false;stop.disabled=true;inputs.forEach(function(v){v.input.disabled=locked;});if(code)code.readOnly=locked;input.disabled=false;}
      }
      run=btn('运行输入',function(){act('run');});main.appendChild(run);
      if(!exam){submit=btn('提交',function(){act('submit');},true);main.appendChild(submit);}
      stop=btn('停止',function(){leave();});stop.disabled=true;main.appendChild(stop);
      if(exam)main.appendChild(el('p','note','答案自动保存，交卷后统一运行判分。'));
    }
    main.appendChild(output);
    if(!exam){var mark=btn(MARKS[key]?'★ 已标记':'☆ 标记待复习',function(){if(MARKS[key])delete MARKS[key];else MARKS[key]=true;save(LSKEY.marks,MARKS);renderPractice();});side.appendChild(mark);}
    return {main:main,side:side};
  }
  if(typeof window!=='undefined'&&window.__CQUIZ_TEST__)window.__pythonExercises={judge:judge,rules:PythonExerciseRules,question:question};
  return {question:question,render:render,gradePaper:gradePaper,fixRecord:fixRecord,credited:credited,leave:leave,rule:rule};
})();
