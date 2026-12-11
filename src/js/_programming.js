
var ProgrammingPage=(function(){
  'use strict';
  var KEY='cqframe.programming.v1',MAX_CODE=65536,MAX_INPUT=16384,MAX_OUTPUT=65536,encoder=null;
  function bytes(s){if(!encoder)encoder=new TextEncoder();return encoder.encode(s).length;}
  function normalize(s){return s.replace(/\r\n/g,'\n').replace(/\n$/,'');}
  function makeTest(c){
    var test={id:c.id,stdin:c.stdin,expected:c.stdout};
    if(c.stdoutAlternatives)test.expectedAlternatives=c.stdoutAlternatives.slice();
    if(c.inputFiles)test.inputFiles=c.inputFiles;
    if(c.outputFiles)test.expectedFiles=c.outputFiles;
    if(c.fileProtocol!==undefined)test.fileProtocol=c.fileProtocol;
    if(c.checkStdout!==undefined)test.checkStdout=c.checkStdout;
    if(c.windowsPaths!==undefined)test.windowsPaths=c.windowsPaths;
    if(c.databaseChecks!==undefined)test.databaseChecks=c.databaseChecks;
    if(c.outputCompare!==undefined)test.outputCompare=c.outputCompare;
    if(c.fileComparisons!==undefined)test.fileComparisons=c.fileComparisons;
    if(c.outputCompare!==undefined||c.fileComparisons!==undefined)test.comparisonProtocol=1;
    return test;
  }
  function previewTest(q,stdin){
    var first=q.tests.find(function(test){return test.inputFiles||test.outputFiles;});
    var test={id:'custom',stdin:stdin};
    if(first){
      test.inputFiles=first.inputFiles;
      test.expectedFiles=first.outputFiles;
      if(first.fileProtocol!==undefined)test.fileProtocol=first.fileProtocol;
      if(first.windowsPaths!==undefined)test.windowsPaths=first.windowsPaths;
    }
    return test;
  }
  function inspectFiles(result,test){
    var expected=test.expectedFiles||[],actual=result.outputFiles||[],remaining=65536;
    if(!Array.isArray(actual)||actual.length!==expected.length)throw new Error('输出文件回包不完整');
    return expected.map(function(file,i){
      var got=actual[i];
      if(!got||got.name!==file.name)throw new Error('输出文件名不匹配');
      if(got.state==='present'){
        if(typeof got.data!=='string'||got.data.length>Math.ceil(remaining/3)*4)throw new Error('输出文件回包超限');
        var raw=atob(got.data);
        if(btoa(raw)!==got.data||raw.length!==got.bytes||got.bytes>remaining)throw new Error('输出文件回包大小无效');
        remaining-=got.bytes;
      }else if(got.state==='too_large'){
        if(!Number.isInteger(got.bytes)||got.bytes<=remaining)throw new Error('输出文件大小无效');
      }else if(got.state!=='missing')throw new Error('输出文件状态无效');
      return got;
    });
  }
  function fileText(file){
    if(file.state==='missing')return '未生成';
    if(file.state==='too_large')return '超出核对上限（'+file.bytes+' 字节）';
    var raw=atob(file.data);
    if(!raw.length)return '空文件';
    var truncated=raw.length>65536,suffix=truncated?'\n（仅显示前 64 KiB，文件共 '+raw.length+' 字节；判分使用完整文件）':'';
    if(truncated)raw=raw.slice(0,65536);
    try{
      var text=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,function(c){return c.charCodeAt(0);}),{stream:truncated});
      if(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))return text+suffix;
    }catch(error){}
    return 'Base64 '+(truncated?btoa(raw):file.data)+suffix;
  }
  function matchesExpected(actual,test){if(test.outputCompare!==undefined)return OutputComparisons.compare(actual,test.expected,test.outputCompare);var candidates=[test.expected];if(test.expectedAlternatives!==undefined){if(!Array.isArray(test.expectedAlternatives)||test.expectedAlternatives.length<1||test.expectedAlternatives.length>3)throw new Error('候选输出数量无效');candidates=candidates.concat(test.expectedAlternatives);}return candidates.some(function(value){if(typeof value!=='string'||bytes(value)>MAX_OUTPUT)throw new Error('候选输出无效或超限');return normalize(actual)===normalize(value);});}
  function validateWorkspace(input,ids){
    if(!input||input.format!=='cquiz-programming-workspace'||input.version!==1||!input.drafts||typeof input.drafts!=='object'||Array.isArray(input.drafts))throw new Error('需要版本1的编程草稿备份。');
    if(ids.indexOf(input.selected)<0)throw new Error('备份选题不存在，请使用对应版本的题目。');
    var drafts=Object.create(null);Object.keys(input.drafts).forEach(function(id){var d=input.drafts[id];if(ids.indexOf(id)<0)throw new Error('备份含当前页面不存在的编程题：'+id);if(!d||typeof d.code!=='string'||typeof d.input!=='string'||bytes(d.code)>MAX_CODE||bytes(d.input)>MAX_INPUT||typeof d.marked!=='boolean')throw new Error('编程草稿字段或大小不符合要求：'+id);drafts[id]={code:d.code,input:d.input,marked:d.marked};});
    return {format:'cquiz-programming-workspace',version:1,selected:input.selected,drafts:drafts};
  }
  function indent(text,start,end,shift){
    if(!shift&&start===end)return {text:text.slice(0,start)+'    '+text.slice(end),start:start+4,end:start+4};
    var first=text.slice(0,start).lastIndexOf('\n')+1,last=end>start&&text[end-1]==='\n'?end-1:end,segment=text.slice(first,last),lines=segment.split('\n'),startDelta=0,total=0;
    lines=lines.map(function(line,i){var n=shift?(line.match(/^ {1,4}|^\t/)||[''])[0].length:4;var d=shift?-n:n;if(!i)startDelta=d;total+=d;return shift?line.slice(n):'    '+line;});
    return {text:text.slice(0,first)+lines.join('\n')+text.slice(last),start:Math.max(first,start+startDelta),end:Math.max(first,end+total)};
  }
  function inspectResponse(request,response){
    request.tests.forEach(function(test){if(test.outputCompare!==undefined||test.fileComparisons!==undefined){if(request.language!=='python')throw new Error('新比较方式仅用于Python');OutputComparisons.validateTest(test);}});
    function text(s,label,max){if(typeof s!=='string'||bytes(s)>max)throw new Error(label+'无效或超过展示上限');return s;}
    if(!response||response.protocol!==1||response.requestId!==request.requestId)throw new Error('运行回包版本或任务标识不匹配');
    if(response.status==='completed'&&request.pythonLibraries!==undefined&&response.environmentId!==PythonLibraries.environment(request.pythonLibraries))throw new Error('运行器未确认所需Python库配置');
    var diagnostics=response.diagnostics===undefined?'':text(response.diagnostics,'编译信息',MAX_OUTPUT);
    if(['compile_error','tool_error'].indexOf(response.status)>=0)return {status:response.status,diagnostics:diagnostics,items:[],passed:0,total:request.tests.length};
    if(response.status!=='completed'||!Array.isArray(response.cases)||response.cases.length!==request.tests.length)throw new Error('运行回包缺少测试结果');
    var seen=Object.create(null),map=Object.create(null);response.cases.forEach(function(c){if(!c||typeof c.id!=='string'||seen[c.id])throw new Error('运行回包含重复测试标识');seen[c.id]=true;map[c.id]=c;});
    var items=request.tests.map(function(t){
      var c=map[t.id];
      if(!c||['completed','timeout','output_limit','stack_limit','runtime_error','tool_error'].indexOf(c.status)<0)throw new Error('运行回包测试标识或状态错误');
      var stdout=text(c.stdout,'标准输出',MAX_OUTPUT),stderr=text(c.stderr===undefined?'':c.stderr,'标准错误',MAX_OUTPUT);
      if(bytes(stdout)+bytes(stderr)>MAX_OUTPUT)throw new Error('回包合计输出超出展示上限');
      if(c.status==='completed'&&!Number.isInteger(c.exitCode))throw new Error('正常运行结果缺少退出码');
      var kind=c.fileFlushFailed===true?'runtime_error':c.status,actualFiles=[];
      if(kind==='completed'){
        if(t.fileProtocol>=2&&c.fileProtocol!==t.fileProtocol)throw new Error('运行引擎未确认文件协议'+t.fileProtocol+'，请更新运行器');
        if(t.windowsPaths===true&&c.windowsPaths!==true)throw new Error('运行引擎未确认 Windows 路径映射，请更新运行器');
        if(c.exitCode!==0)kind='runtime_error';
        else{
          actualFiles=inspectFiles(c,t);
          if(request.kind==='run')kind='run';
          else if(t.expectedFiles){
            var dbs=t.databaseChecks||[];
            if(dbs.length&&(c.databaseProtocol!==1||!Array.isArray(c.databaseResults)||c.databaseResults.length!==dbs.length||!c.databaseResults.every(function(r,i){return r&&r.file===dbs[i].file&&typeof r.good==='boolean'&&typeof r.reason==='string'&&r.reason.length<=200;})))throw new Error('运行器未完整确认数据库内容核对');
            kind=actualFiles.every(function(file,i){var index=dbs.findIndex(function(db){return db.file===file.name;}),rule=(t.fileComparisons||[]).find(function(r){return r.file===file.name;});return file.state==='present'&&(index>=0?c.databaseResults[index].good:rule?OutputComparisons.fileMatch(file,t.expectedFiles[i],rule):file.data===t.expectedFiles[i].data);})&&(t.checkStdout!==true||matchesExpected(stdout,t))?'pass':'wrong_output';
          }
          else kind=matchesExpected(stdout,t)?'pass':'wrong_output';
        }
      }
      return {id:t.id,stdin:t.stdin,expected:t.expected,stdout:stdout,stderr:stderr,exitCode:c.exitCode,
        kind:kind,inputFiles:t.inputFiles,expectedFiles:t.expectedFiles,outputFiles:actualFiles,expectedAlternatives:t.expectedAlternatives,checkStdout:t.checkStdout,databaseResults:c.databaseResults,outputCompare:t.outputCompare,fileComparisons:t.fileComparisons};
    });
    items.forEach(function(item){
      var limit=map[item.id].fileLimit;
      if(limit!==undefined)item.fileLimit=text(limit,'文件限额提示',256);
      if(map[item.id].fileFlushFailed===true)item.fileFlushFailed=true;
    });
    return {status:'completed',diagnostics:diagnostics,items:items,passed:items.filter(function(c){return c.kind==='pass';}).length,total:items.length};
  }
  function createBridge(onChange){
    var adapter=null,active=null,sequence=0;
    function cancel(reason){var task=active;if(!task)return;active=null;clearTimeout(task.timer);task.controller.abort();try{adapter.cancel(task.request.requestId);}catch(e){}onChange({state:'cancelled',message:reason||'任务已停止，结果已失效。'});}
    function connect(next){if(!next||next.protocol!==1||typeof next.name!=='string'||!next.name.trim()||next.name.length>100||typeof next.execute!=='function'||typeof next.cancel!=='function'||!Number.isInteger(next.responseWaitMs)||next.responseWaitMs<1000||next.responseWaitMs>120000)throw new Error('运行组件配置不完整');cancel('运行引擎已切换。');adapter=next;onChange({state:'connected',message:'运行引擎：'+next.name});}
    function disconnect(){cancel('运行引擎已断开。');adapter=null;onChange({state:'disconnected',message:'运行组件尚未就绪，可继续编辑和保存草稿。'});}
    function run(input){
      if(!adapter)throw new Error('运行引擎尚未接入');cancel('新任务已替换旧任务。');var request=JSON.parse(JSON.stringify(input));request.protocol=1;request.requestId='program-'+(++sequence);var task={request:request,controller:new AbortController(),timer:null};active=task;onChange({state:'pending',message:request.kind==='run'?'正在运行自定义输入…':'正在检查公开用例…',request:request});
      task.timer=setTimeout(function(){if(active!==task)return;cancel('等待引擎响应超时，已请求停止；不判为答案错误。');},adapter.responseWaitMs);
      Promise.resolve().then(function(){if(active!==task)return null;return adapter.execute(JSON.parse(JSON.stringify(request)),{signal:task.controller.signal});}).then(function(response){if(active!==task)return;var result=inspectResponse(request,response);active=null;clearTimeout(task.timer);onChange({state:'done',request:request,result:result});}).catch(function(e){if(active!==task)return;active=null;clearTimeout(task.timer);task.controller.abort();try{adapter.cancel(request.requestId);}catch(ignore){}onChange({state:'error',message:'运行接口或环境异常：'+String(e&&e.message||e)});});
      return request.requestId;
    }
    return {connect:connect,disconnect:disconnect,run:run,cancel:cancel,ready:function(){return !!adapter;},busy:function(){return !!active;},name:function(){return adapter?adapter.name:'';}};
  }
  var practiceContext=null,bank=null,state=null,ui=null,reader=null,fileToken=0,storageBlocked=false,rawBackup=null,lastResult=null;
  function getBank(all){if(!bank){var source=document.getElementById('programming-data');bank=JSON.parse(source.textContent);if(bank.version!==1||!Array.isArray(bank.questions))throw new Error('编程题页面数据不可用');}var extra=typeof PAPERS==='undefined'?[]:PAPERS.filter(function(p){return !!p.libraryId&&(all||typeof ACTIVE_LIBRARY==='undefined'||p.libraryId===ACTIVE_LIBRARY);}).reduce(function(a,p){return a.concat(p.programQuestions||[]);},[]);return Object.assign({},bank,{questions:(all||typeof ACTIVE_LIBRARY==='undefined'||ACTIVE_LIBRARY==='builtin'?bank.questions:[]).concat(extra)});}
  function ids(){return getBank(!!practiceContext).questions.map(function(q){return q.id;});}
  function question(){return getBank(!!practiceContext).questions.filter(function(q){return q.id===state.selected;})[0];}
  function draft(){var q=question();if(!state.drafts[q.id])state.drafts[q.id]={code:q.starter,input:q.examples.length?q.examples[0].stdin:'',marked:false};return state.drafts[q.id];}
  function notify(message){if(ui){ui.status.textContent=message;ui.status.hidden=!message;}}
  function persist(){if(storageBlocked){notify('已有草稿无法读取，暂未覆盖。请先导出原始备份，或导入有效的编程草稿备份。');return false;}try{validateWorkspace(state,getBank(true).questions.map(function(q){return q.id;}));if(!window.CQStorage.setRaw(KEY,JSON.stringify(state)))throw new Error('保存失败');if(ui)ui.saved.textContent='草稿已保存到本机';return true;}catch(e){notify('本机保存失败，请导出代码或编程草稿备份。');if(ui)ui.saved.textContent='尚未保存';return false;}}
  function saveFile(text,name,type){var url=URL.createObjectURL(new Blob([text],{type:type||'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(url);a.remove();},500);}
  function abortRead(){fileToken++;if(reader&&reader.readyState===1)reader.abort();}
  function invalidate(message){bridge.cancel(message);if(lastResult&&ui){ui.result.classList.add('program-stale');ui.resultTitle.textContent='旧结果已失效 · 请重新运行';}notify(message||'代码已变更，请重新运行。');}
  var labels={pass:'通过',wrong_output:'输出不符',run:'运行完成',timeout:'运行超时',output_limit:'输出超限',stack_limit:'栈空间超限（2 MiB）',runtime_error:'运行异常',tool_error:'工具或环境限制'};
  var bridge=createBridge(function(event){
    if(!ui)return;
    if(event.state==='done'){lastResult=event;renderResult(event);if(practiceContext&&practiceContext.onResult)practiceContext.onResult(event);}else notify(event.message);
    paintControls();
  });
  function paintControls(){if(!ui)return;var ready=bridge.ready(),busy=bridge.busy();ui.run.disabled=!ready||busy;ui.submit.disabled=!ready||busy||!!(practiceContext&&practiceContext.owner.done);ui.stop.disabled=!busy;ui.engine.textContent=ready?(APP_PROFILE==='public'?'本机编译与运行':'运行引擎：'+bridge.name()):(APP_PROFILE==='public'?'编译器暂不可用':'运行引擎待接入');ui.engine.textContent=question()&&question().language==='python'?'本机 Python 运行':ui.engine.textContent;ui.engineHint.textContent=ready?(practiceContext?'提交后记录本组成绩；全部公开用例通过算答对。工具或环境限制不记作答错。':'运行与提交均在本机离线执行。'):'暂时无法运行代码，可继续编辑和导出草稿。';}
  function node(tag,cls,text){return el(tag,cls,text);}
  function panel(title){var p=node('section','card program-panel');p.appendChild(node('h3',null,title));return p;}
  function field(title,text,parent){parent.appendChild(node('h4',null,title));parent.appendChild(node('pre','program-text',text));}
  function fileFields(title,files,parent){
    (files||[]).forEach(function(file){field(title+' '+file.name,fileText(file),parent);});
  }
  function updateLines(){ui.lines.textContent=Array.from({length:ui.code.value.split('\n').length},function(_,i){return i+1;}).join('\n');ui.lines.scrollTop=ui.code.scrollTop;ui.counter.textContent=bytes(ui.code.value)+' / '+MAX_CODE+' 字节';}
  function paintDirectory(){emptyNode(ui.directory);getBank().questions.forEach(function(q,i){var d=state.drafts[q.id],b=btn(String(i+1)+(d&&d.marked?' ★':''),function(){select(q.id);});b.className='program-cell'+(q.id===state.selected?' current':'')+(d&&d.code!==q.starter?' written':'');b.title=q.id+' · '+q.title+(d&&d.code!==q.starter?' · 已编写':' · 待编写');b.setAttribute('aria-label',b.title);b.setAttribute('aria-current',q.id===state.selected?'true':'false');ui.directory.appendChild(b);});ui.mark.textContent=draft().marked?'★ 已标记':'☆ 标记本题';}
  function select(id){if(state.selected===id)return;abortRead();invalidate('已切题；旧运行已停止。');state.selected=id;lastResult=null;persist();paintQuestion();}
  function paintQuestion(){
    var q=question(),d=draft();ui.code.setAttribute('aria-label',q.language==='python'?'Python程序代码':'C程序代码');ui.title.textContent=q.title;ui.id.textContent=(APP_PROFILE==='public'?'':q.id+' · ')+'第 '+(ids().indexOf(q.id)+1)+' / '+ids().length+' 题 · 公开用例 '+q.tests.length+' 组';emptyNode(ui.statement);field('题目要求',q.statement,ui.statement);(q.imgs&&q.imgs.data||[]).forEach(function(src,i){var im=node('img');im.src=src;im.alt='题目插图 '+(i+1);im.style.maxWidth='100%';ui.statement.appendChild(im);});var more=node('details','program-problem-details');more.appendChild(node('summary',null,'输入输出说明与样例'));field('输入说明',q.input,more);field('输出说明',q.output,more);if(q.rangeNote)more.appendChild(node('p','note',q.rangeNote));more.appendChild(ui.examples);ui.statement.appendChild(more);
    emptyNode(ui.examples);q.examples.forEach(function(c,i){var example=node('section','program-example');example.appendChild(node('h4',null,'样例 '+(i+1)));field('输入',c.stdin,example);field('输出',c.stdout,example);example.appendChild(btn('用作自定义输入',function(){abortRead();invalidate('自定义输入已变更。');ui.stdin.value=c.stdin;ui.inputDetails.open=true;draft().input=c.stdin;persist();}));ui.examples.appendChild(example);});
    emptyNode(ui.publicCases);q.tests.forEach(function(c,i){var details=node('details','program-case');details.appendChild(node('summary',null,'公开用例 '+(i+1)+' · '+(c.kind==='source-sample'?'题面样例':'边界与补充')));field('输入',c.stdin,details);field('预期输出',c.stdout,details);(c.stdoutAlternatives||[]).forEach(function(value){field('也接受以下输出',value,details);});ui.publicCases.appendChild(details);});ui.code.value=d.code;ui.stdin.value=d.input;ui.inputDetails.open=!!d.input;ui.code.scrollTop=0;updateLines();ui.result.hidden=true;ui.result.classList.remove('program-stale');ui.saved.textContent=storageBlocked?'原草稿格式异常，保存已暂停':'本题草稿自动保存';paintDirectory();paintControls();notify(bridge.ready()?'':'暂时无法运行代码，可继续编辑和导出草稿。');
  }
  function renderResult(event){
    var r=event.result, selfTest=event.request.kind==='run';
    ui.result.hidden=false;
    ui.result.classList.remove('program-stale');
    var heading=r.status==='compile_error'?'编译未通过':r.status==='tool_error'?'工具或环境限制':
      selfTest?'自定义运行结果':'公开用例 '+r.passed+' / '+r.total+' 通过';
    ui.resultTitle.textContent=heading;
    ui.result.dataset.result=r.status!=='completed'?'error':selfTest?'run':r.passed===r.total?'pass':'partial';
    emptyNode(ui.resultBody);
    if(r.diagnostics)field('编译信息',r.diagnostics,ui.resultBody);
    r.items.forEach(function(c,i){
      var details=node('details','program-case program-verdict-'+c.kind);
      details.open=selfTest;
      details.appendChild(node('summary',null,(selfTest?'自定义输入':'用例 '+(i+1))+' · '+labels[c.kind]));
      field('输入',c.stdin,details);
      fileFields('输入文件',c.inputFiles,details);
      var outputs=node('div','program-case-outputs'),actual=node('div');
      field('实际标准输出',c.stdout,actual);
      outputs.appendChild(actual);
      if(c.expected!==undefined&&(!c.expectedFiles||c.checkStdout===true)){
        var expected=node('div');
        field('预期输出',c.expected,expected);
        if(c.outputCompare)expected.appendChild(node('p','note',OutputComparisons.describe(c.outputCompare)));
        (c.expectedAlternatives||[]).forEach(function(value){field('也接受以下输出',value,expected);});
        outputs.classList.add('program-case-compare');
        outputs.appendChild(expected);
      }
      details.appendChild(outputs);
      if(!selfTest)(c.fileComparisons||[]).forEach(function(rule){details.appendChild(node('p','note','文件 '+rule.file+'：'+OutputComparisons.describe(rule)+' · '+rule.encoding));});
      fileFields('实际输出文件',c.outputFiles,details);
      if(!selfTest){fileFields('预期输出文件',(c.expectedFiles||[]).filter(function(f){return !(c.databaseResults||[]).some(function(db){return db.file===f.name;});}),details);(c.databaseResults||[]).forEach(function(db){details.appendChild(node('p','note','数据库 '+db.file+'：'+(db.good?'表数据符合':db.reason)));});}
      if(c.stderr)field('标准错误',c.stderr,details);
      if(c.fileLimit)field('文件限额提示',c.fileLimit,details);
      if(c.fileFlushFailed)field('文件写入失败','程序退出时有输出文件未能写入。',details);
      if(c.exitCode!==undefined)details.appendChild(node('p','note','退出码：'+c.exitCode));
      ui.resultBody.appendChild(details);
    });
    notify('');
  }
  function request(kind){abortRead();var q=question(),d=draft();if(bytes(d.code)>MAX_CODE||bytes(d.input)>MAX_INPUT){notify('代码最多64KiB，自定义输入最多16KiB；请缩短后再运行。');return;}persist();try{bridge.run({questionId:q.id,language:q.language||'c',pythonLibraries:q.pythonLibraries,kind:kind,code:d.code,tests:kind==='run'?[previewTest(q,d.input)]:q.tests.map(makeTest)});}catch(e){notify(e.message);}}
  function readFile(file,max,done){abortRead();if(!file)return;if(file.size>max){notify('文件过大，未改变当前草稿。');return;}var token=fileToken,id=state.selected;reader=new FileReader();reader.onload=function(){if(!ui||token!==fileToken||id!==state.selected)return;done(reader.result);};reader.onerror=function(){if(ui&&token===fileToken)notify('文件读取失败，请重新选择。');};reader.readAsText(file,'utf-8');}
  function leave(){abortRead();bridge.cancel('已离开本题，任务已停止。');ui=null;lastResult=null;practiceContext=null;}
  function mount(host,options){
    leave();practiceContext=options||null;var data=getBank(!!practiceContext);if(!data.questions.length){emptyNode(host);var empty=node('section','card');empty.appendChild(node('h2',null,'尚未添加编程题'));empty.appendChild(node('p',null,'导入含编程题的程序题包后即可开始。'));empty.appendChild(btn('导入 / 管理题包',openQuestionPacks,true));host.appendChild(empty);return;}state={format:'cquiz-programming-workspace',version:1,selected:data.questions[0].id,drafts:Object.create(null)};storageBlocked=false;rawBackup=null;var loadMessage='';try{var raw=localStorage.getItem(KEY);if(raw){rawBackup=raw;state=validateWorkspace(JSON.parse(raw),getBank(true).questions.map(function(q){return q.id;}));if(ids().indexOf(state.selected)<0)state.selected=data.questions[0].id;rawBackup=null;}}catch(e){storageBlocked=true;loadMessage='已有编程草稿暂无法读取，原数据已保留；可导出原始备份。';}
    if(practiceContext)state.selected=practiceContext.id;
    emptyNode(host);var root=node('div','program-page'),header=node('header','card program-head'),heading=node('div');heading.appendChild(node('div','program-eyebrow','CODE STATION / PROGRAMMING'));heading.appendChild(node('h2',null,'编程专练'));heading.appendChild(node('p',null,'编写代码，运行样例或提交判分。'));header.appendChild(heading);var art=node('div','program-art');art.setAttribute('aria-hidden','true');art.appendChild(node('span',null,'{ C / Python }'));header.appendChild(art);root.appendChild(header);
    var enginePanel=node('section','card program-engine'),engine=node('strong'),engineHint=node('p','note');enginePanel.appendChild(engine);enginePanel.appendChild(engineHint);root.appendChild(enginePanel);
    var grid=node('div','program-grid'),main=node('div','program-main'),side=node('aside','card program-sidebar');grid.appendChild(main);grid.appendChild(side);root.appendChild(grid);
    var statementPanel=panel('题目'),id=node('p','program-id'),title=node('h2'),statement=node('div'),examples=node('div','program-examples');statementPanel.appendChild(id);statementPanel.appendChild(title);statementPanel.appendChild(statement);statementPanel.appendChild(examples);main.appendChild(statementPanel);
    var editor=panel('代码工作区'),tools=node('div','toolbar'),mark=btn('☆ 标记本题',function(){draft().marked=!draft().marked;persist();paintDirectory();}),codeFile=node('input');codeFile.type='file';codeFile.accept='.py,.c,.txt,text/plain';codeFile.setAttribute('aria-label','导入代码文件');tools.appendChild(codeFile);tools.appendChild(btn('导出代码',function(){saveFile(draft().code,question().id.replace(/[^\w\u4e00-\u9fff-]/g,'-')+(question().language==='python'?'.py':'.c'));}));tools.appendChild(btn('恢复初始代码',function(){if(!confirm('恢复本题初始代码？当前代码将被替换。'))return;abortRead();invalidate('已恢复初始代码。');draft().code=question().starter;ui.code.value=draft().code;updateLines();persist();paintDirectory();}));tools.appendChild(mark);editor.appendChild(tools);
    var editBox=node('div','program-editor'),lines=node('pre','program-lines'),code=node('textarea','program-code');lines.setAttribute('aria-hidden','true');code.spellcheck=false;code.wrap='off';code.setAttribute('aria-label','C程序代码');code.setAttribute('autocapitalize','off');code.setAttribute('autocomplete','off');editBox.appendChild(lines);editBox.appendChild(code);editor.appendChild(editBox);var editMeta=node('div','program-edit-meta'),saved=node('span'),counter=node('span');editMeta.appendChild(saved);editMeta.appendChild(counter);editor.appendChild(editMeta);main.appendChild(editor);
    var runPanel=node('section','program-run-panel'),inputDetails=node('details','program-input-details');
    var stdin=node('textarea','program-stdin');stdin.rows=4;stdin.spellcheck=false;stdin.setAttribute('aria-label','自定义标准输入');
    inputDetails.appendChild(node('summary',null,'自定义输入'));inputDetails.appendChild(stdin);runPanel.appendChild(inputDetails);
    var actions=node('div','toolbar program-run-actions');
    var run=btn('运行输入',function(){request('run');}),submit=btn('提交',function(){request('submit');},true);
    var stop=btn('停止',function(){bridge.cancel('已停止运行。');});
    actions.appendChild(run);actions.appendChild(submit);actions.appendChild(stop);runPanel.appendChild(actions);
    runPanel.appendChild(node('p','note','运行输入用于自测，提交会按公开用例判分。'));
    var status=node('p','program-status');status.setAttribute('role','status');runPanel.appendChild(status);
    var result=node('section','program-result'),resultTitle=node('h3'),resultBody=node('div');
    result.hidden=true;resultTitle.setAttribute('aria-live','polite');
    result.appendChild(resultTitle);result.appendChild(resultBody);runPanel.appendChild(result);
    editor.appendChild(runPanel);
    side.appendChild(node('h2',null,'编程目录'));var directory=node('div','program-directory');side.appendChild(directory);side.appendChild(node('p','note','深底：当前题 · 浅蓝：已编写 · ★：已标记。判分结果请看提交报告。'));side.appendChild(node('h3',null,'公开用例'));side.appendChild(node('p','note','换行格式自动统一，允许末尾多一个换行；其余空格、标点和小数位需一致。有多种参考输出时，匹配其中一种即可。'));var publicCases=node('div');side.appendChild(publicCases);
    var backup=panel('草稿备份'),backupTools=node('div','toolbar');backupTools.appendChild(btn('导出编程草稿',function(){saveFile(rawBackup||JSON.stringify(state,null,2),rawBackup?'编程草稿-原始备份.json':'编程草稿.json','application/json;charset=utf-8');}));var workspaceFile=node('input');workspaceFile.type='file';workspaceFile.accept='.json,application/json';workspaceFile.setAttribute('aria-label','导入编程草稿备份');backupTools.appendChild(workspaceFile);backup.appendChild(backupTools);backup.appendChild(node('p','note','代码草稿需单独导出；学习成绩、复习与进度沿用普通练习记录。升级保留本页草稿；确认清空全部学习数据时才会一并删除。'));root.appendChild(backup);host.appendChild(root);
    ui={root:root,title:title,id:id,statement:statement,examples:examples,directory:directory,publicCases:publicCases,code:code,stdin:stdin,inputDetails:inputDetails,lines:lines,saved:saved,counter:counter,status:status,engine:engine,engineHint:engineHint,run:run,submit:submit,stop:stop,mark:mark,result:result,resultTitle:resultTitle,resultBody:resultBody};
    function edited(){abortRead();invalidate('代码或输入已变更，旧结果失效。');draft().code=code.value;draft().input=stdin.value;updateLines();if(bytes(code.value)>MAX_CODE||bytes(stdin.value)>MAX_INPUT){notify('内容超过64KiB代码或16KiB输入限制，尚未保存；请缩短或导出代码。');saved.textContent='尚未保存';}else persist();paintDirectory();}
    code.oninput=stdin.oninput=edited;code.onscroll=function(){lines.scrollTop=code.scrollTop;};code.onkeydown=function(e){if(e.key==='Tab'){e.preventDefault();var v=indent(code.value,code.selectionStart,code.selectionEnd,e.shiftKey);code.value=v.text;code.setSelectionRange(v.start,v.end);edited();}};
    codeFile.onchange=function(){var f=codeFile.files[0];readFile(f,MAX_CODE,function(text){if(bytes(text)>MAX_CODE){notify('代码文件内容超限，未改变草稿。');return;}invalidate('已导入代码，旧结果失效。');draft().code=text;code.value=text;updateLines();persist();paintDirectory();});};
    workspaceFile.onchange=function(){readFile(workspaceFile.files[0],1048576,function(text){try{var next=validateWorkspace(JSON.parse(text),getBank(true).questions.map(function(q){return q.id;}));if(!confirm('导入将替换本页全部编程草稿。继续吗？'))return;if(!window.CQStorage.setRaw(KEY,JSON.stringify(next)))throw new Error('保存失败');bridge.cancel('已恢复编程草稿。');state=next;if(practiceContext)state.selected=practiceContext.id;storageBlocked=false;rawBackup=null;lastResult=null;paintQuestion();notify('编程草稿已恢复，普通练习与考试记录未改变。');}catch(e){notify('导入失败，原草稿保留：'+e.message);}});};
    paintQuestion();if(practiceContext&&practiceContext.owner.done)ui.code.readOnly=true;if(loadMessage)notify(loadMessage);
  }
  if(typeof window==='object'&&typeof window.addEventListener==='function'){window.addEventListener('pagehide',function(){abortRead();bridge.cancel('页面已离开，任务已停止。');});document.addEventListener('visibilitychange',function(){if(document.hidden)bridge.cancel('页面进入后台，任务已停止。');});}
  function renderPractice(cur,q,onResult){
    var host=node('div');mount(host,{id:q.id,owner:SESSION,onResult:onResult});
    var main=host.querySelector('.program-main'),side=host.querySelector('.program-sidebar'),engine=host.querySelector('.program-engine'),backup=host.querySelector('.program-page > section:last-child');
    main.insertBefore(engine,main.firstChild);var heading=side.querySelector('h2');if(heading)heading.remove();var directory=side.querySelector('.program-directory');if(directory){var note=directory.nextElementSibling;if(note)note.remove();directory.remove();}
    var id=main.querySelector('.program-id');if(id)id.remove();if(ui.title&&q.title&&q.statement&&q.title.indexOf(q.statement)>=0)ui.title.remove();var mark=ui.mark;if(mark)mark.remove();if(backup&&backup!==engine){var details=node('details','program-backup');details.appendChild(node('summary',null,'代码草稿备份'));details.appendChild(backup);main.appendChild(details);}
    return {main:main,side:side};
  }
  return {renderPractice:renderPractice,mount:mount,leave:leave,connect:function(a){bridge.connect(a);},disconnect:function(){bridge.disconnect();},validateWorkspace:validateWorkspace,inspectResponse:inspectResponse,createBridge:createBridge,indent:indent,normalize:normalize,makeTest:makeTest,previewTest:previewTest,fileText:fileText,limits:{codeBytes:MAX_CODE,inputBytes:MAX_INPUT,outputBytes:MAX_OUTPUT}};
})();
if(typeof window==='object')window.CQuizProgramming=ProgrammingPage;
if(typeof module==='object'&&module.exports)module.exports=ProgrammingPage;
