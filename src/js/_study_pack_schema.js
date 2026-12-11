
var StudyPackSchema=(function(){
  var TYPES=['code_blank','fix','program'];
  function libraries(){return typeof PythonLibraries!=='undefined'?PythonLibraries:require('./_python_libraries.js');}
  function comparisons(){return typeof OutputComparisons!=='undefined'?OutputComparisons:require('./_output_comparisons.js');}
  function codeType(t){return TYPES.indexOf(t)>=0;}
  // FNV-1a 64 identifies scoring-shape changes; this is not a grade signature.
  // Two 32-bit limbs keep the synchronous schema/backup path independent of crypto APIs.
  function fingerprint(text){
    var hi=0xcbf29ce4,lo=0x84222325;
    for(var b of new TextEncoder().encode(text)){lo=(lo^b)>>>0;var prior=lo;lo=Math.imul(prior,435)>>>0;hi=(Math.imul(hi,435)+Math.imul(prior,256)+Math.floor(prior*435/4294967296))>>>0;}
    return hi.toString(16).padStart(8,'0')+lo.toString(16).padStart(8,'0');
  }
  function rubricId(q,points){return 'parts-v1:'+fingerprint(JSON.stringify([q.type,q.grading,q.code,q.blanks?q.blanks.map(function(b){return [b.num,b.answers];}):q.faults.map(function(f){return [f.line,f.original,f.fixed];}),!!q.requireMarker,points,q.tests.map(function(t){return [t.id,t.stdin,t.stdout,t.stdoutAlternatives,t.inputFiles,t.outputFiles,t.checkStdout,t.windowsPaths];})]));}
  function fileList(value,language,role,fileProtocol){
    if(value===undefined)return [];
    if(!Array.isArray(value)||value.length<1||value.length>8)throw new Error('每组文件须有 1 至 8 项');
    var python=language==='python',paths=python&&fileProtocol>=2,maxBytes=python&&role==='input'?1048576:65536;
    var names=new Set(),remaining=maxBytes,limit=maxBytes===1048576?'1 MiB':'64 KiB';
    var namePattern=python?/^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,63}$/u:/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
    return value.map(function(file){
      if(!file||typeof file!=='object'||Object.keys(file).length!==2||typeof file.name!=='string'||
        !(paths?file.name.split('/').length<=4&&new TextEncoder().encode(file.name).length<=240&&file.name.split('/').every(function(part){return namePattern.test(part);}):namePattern.test(file.name))||names.has(file.name))
        throw new Error(paths?'相对路径须唯一，最多 4 段、240 个 UTF-8 字节；每段 1 至 64 个中英文字母、数字、点、下划线或连字符，以字母或数字开头':
          '文件名须唯一，使用 1 至 64 个'+(python?'中英文字母':'英文字母')+'、数字、点、下划线或连字符，并以字母或数字开头；不含目录');
      if(typeof file.data!=='string'||file.data.length>Math.ceil(remaining/3)*4)throw new Error('文件内容超出 '+limit+' 合计限制');
      var raw=atob(file.data);
      if(btoa(raw)!==file.data||raw.length>remaining)throw new Error('文件内容需使用规范 Base64，合计最多 '+limit);
      names.add(file.name);
      remaining-=raw.length;
      return {name:file.name,data:file.data};
    });
  }
  function testFiles(input,output,language,fileProtocol,windowsPaths){
    if(fileProtocol!==undefined&&![1,2,3,4].includes(fileProtocol)||fileProtocol>=2&&language!=='python')throw new Error('文件协议仅支持旧版或 Python 版本 2、3');
    if(windowsPaths!==undefined&&(![3,4].includes(fileProtocol)||typeof windowsPaths!=='boolean'||input===undefined&&output===undefined))throw new Error('windowsPaths 仅用于版本3 Python 文件用例，且须为布尔值');
    var ins=fileList(input,language,'input',fileProtocol),outs=fileList(output,language,'output',fileProtocol);
    if(!(fileProtocol>=2)&&outs.some(function(file){return ins.some(function(seed){return seed.name===file.name;});}))
      throw new Error('同一用例的输入文件和输出文件须使用不同名称');
    if(fileProtocol>=2){
      var files=Array.from(new Set(ins.concat(outs).map(function(file){return file.name;}))),directories=new Set();
      if(windowsPaths){
        directories.add('素材');directories.add('KS');
        if(files.some(function(name){var first=name.split('/')[0];return first.toLowerCase()==='ks'&&first!=='KS';}))throw new Error('Windows 路径素材目录须写为 KS');
      }
      files.forEach(function(name){var parts=name.split('/');for(var i=1;i<parts.length;i++)directories.add(parts.slice(0,i).join('/'));});
      if(directories.size>16)throw new Error('同一用例最多 16 个素材或输出目录');
      if(files.some(function(name){return directories.has(name);}))throw new Error('同一路径不能同时作为文件和目录');
    }
    var fields={};
    if(ins.length)fields.inputFiles=ins;
    if(outs.length)fields.outputFiles=outs;
    return fields;
  }
  function check(input,baseCheck){
    var errors=[];function fail(p,m){if(errors.length<100)errors.push({path:p,message:m});}
    function object(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
    function fields(v,keys,p){if(!object(v)){fail(p,'需要对象');return false;}Object.keys(v).forEach(function(k){if(keys.indexOf(k)<0)fail(p+'.'+k,'不支持此字段');});return true;}
    function text(v,p,max,empty){if(typeof v!=='string'||(max===65536||max===16384?new TextEncoder().encode(v).length:v.length)>max||(!empty&&!v.trim())){fail(p,'文本缺失或超出长度限制');return '';}return v;}
    function list(v,p,max,min){if(!Array.isArray(v)||v.length<(min===undefined?1:min)||v.length>max){fail(p,'数组数量不符合限制');return [];}return v;}
    if(![1,2,3,4,5,6,7,8].includes(input.version))fail('题包.version','study-pack仅支持版本1至8');
    if(new TextEncoder().encode(JSON.stringify(input)).length>2*1024*1024)fail('题包大小','题包超过2MiB限制');
    var synthetic=JSON.parse(JSON.stringify(input)),normalized=[];synthetic.format='cquiz-objective-pack';synthetic.version=3;
    if(Array.isArray(synthetic.papers))synthetic.papers.forEach(function(p,i){
      var raw=input.papers[i];normalized[i]=[];if(!p||typeof p!=='object')return;
      if(!Array.isArray(p.questions))return;
      p.questions=p.questions.map(function(q,j){
        if(!q||!codeType(q.type))return q;
        var at='试卷'+(i+1)+'第'+(j+1)+'题',kind=q.type;
        var allowed=['num','type','stem','topic','tags','analysis','images','points'];
        allowed=allowed.concat(kind==='code_blank'?['code','blanks','pitfall','legacy_note','blank_analysis']:kind==='fix'?['code','faults','tests','quirks']:['input','output','rangeNote','starter','examples','tests','provenance','title','language']);
        if(input.version>=4&&kind!=='program')allowed=allowed.concat(['language','grading'],kind==='code_blank'?['tests']:['requireMarker']);
        if(input.version>=5&&q.language==='python')allowed.push('pythonLibraries');if(input.version>=7&&q.language==='python'&&kind!=='program')allowed.push('manualReview');
        if(input.version>=8&&kind==='fix'&&q.language==='python')allowed.push('structureRule');
        fields(q,allowed,at);if(q.group!==undefined)fail(at,'程序类题目本版不支持小问分组');
        var item={type:kind};
        if(kind!=='program'&&input.version>=4){
          item.language=q.language===undefined?'c':q.language;
          if(!['c','python'].includes(item.language))fail(at+'语言','仅支持 c 或 python');
          if(item.language==='python'){
            if(!['program','parts'].includes(q.grading))fail(at,'Python 填空与改错须显式选择 grading: program 或 parts');
            item.grading=q.grading;
            if(q.quirks!==undefined&&q.quirks!==null)fail(at,'Python 改错不使用 C 的 quirks');
            if(kind==='fix'&&q.requireMarker!==undefined){if(typeof q.requireMarker!=='boolean')fail(at,'requireMarker 须为布尔值');else item.requireMarker=q.requireMarker;}
          }else if(q.grading!==undefined||q.requireMarker!==undefined||kind==='code_blank'&&q.tests!==undefined)fail(at,'运行判分字段仅用于版本4 Python 填空和改错');
        }

        function executableTests(){
          if(input.version>=5&&item.language==='python'){
            if(!Array.isArray(q.pythonLibraries))fail(at,'版本5 Python题须显式声明 pythonLibraries，标准库题使用空数组');
            try{item.pythonLibraries=libraries().normalize(q.pythonLibraries);}catch(e){fail(at,e.message);item.pythonLibraries=[];}
          }else if(q.pythonLibraries!==undefined)fail(at,'pythonLibraries仅用于版本5 Python题');
          var seen=Object.create(null);
          return list(q.tests,at+'测试点',32).map(function(t){
            if(!fields(t,['id','stdin','stdout','stdoutAlternatives','kind','tags','basis','inputFiles','outputFiles','checkStdout','windowsPaths'].concat(input.version>=5?['databaseChecks']:[]).concat(input.version>=6&&item.language==='python'?['outputCompare','fileComparisons']:[]),at+'测试点'))return {};
            var id=text(t.id,at+'测试标识',120,false),meta={};
            if(seen[id])fail(at,'测试标识重复');
            seen[id]=true;
            var fileProtocol=input.version>=2&&item.language==='python'?(input.version>=5?4:Math.min(input.version,3)):1;
            try{Object.assign(meta,testFiles(t.inputFiles,t.outputFiles,item.language,fileProtocol,t.windowsPaths));}
            catch(error){fail(at+'测试文件',error.message);}
            if(t.databaseChecks!==undefined){
              try{meta.databaseChecks=libraries().databaseChecks(t.databaseChecks,meta.outputFiles,item.pythonLibraries,fileProtocol);
                if(meta.databaseChecks.some(function(db){return meta.outputFiles.find(function(f){return f.name===db.file;}).data!=='';}))fail(at,'按数据库内容判分的输出文件data须为空，不同时声明预期原始字节');
              }catch(e){fail(at,e.message);}
            }
            if(t.windowsPaths!==undefined)meta.windowsPaths=t.windowsPaths;
            if(t.checkStdout!==undefined){
              if(!(fileProtocol>=2)||typeof t.checkStdout!=='boolean'||!meta.outputFiles)fail(at,'checkStdout 仅用于版本2或3 Python 输出文件用例，且须为布尔值');
              else meta.checkStdout=t.checkStdout;
            }
            if(meta.outputFiles&&meta.checkStdout!==true&&(t.stdout!==''||t.stdoutAlternatives!==undefined))fail(at,'仅按文件判分的用例 stdout 须为空，不设置等价标准输出');
            if(t.stdoutAlternatives!==undefined)meta.stdoutAlternatives=list(t.stdoutAlternatives,at+'候选输出',3).map(function(value){return text(value,at+'候选输出',65536,true);});
            if(input.version>=6&&item.language==='python'&&(t.outputCompare!==undefined||t.fileComparisons!==undefined)){
              try{
                if(t.outputCompare!==undefined){meta.outputCompare=comparisons().normalize(t.outputCompare);if(meta.outputCompare.mode==='textCondition'&&item.grading==='parts')throw new Error('输出条件仅用于整题判分；不支持逐空或逐处部分分');}
                if(t.fileComparisons!==undefined){
                  if(!Array.isArray(t.fileComparisons))throw new Error('fileComparisons须为数组');
                  meta.fileComparisons=t.fileComparisons.map(function(r){return comparisons().normalize(r,true);});
                }
                comparisons().validateTest(Object.assign({},meta,{comparisonProtocol:1,expected:t.stdout,expectedAlternatives:t.stdoutAlternatives,expectedFiles:meta.outputFiles}));
              }catch(e){fail(at+'测试比较',e.message);}
            }
            if(t.tags!==undefined)meta.tags=list(t.tags,at+'测试标签',20,0).map(function(x){return text(x,at+'标签',100,false);});
            if(t.basis!==undefined)meta.basis=text(t.basis,at+'测试依据',10000,true);
            return Object.assign(meta,{id:id,stdin:text(t.stdin,at+'输入',16384,true),stdout:text(t.stdout,at+'输出',65536,true),kind:t.kind===undefined?'derived':text(t.kind,at+'测试类别',100,false)});
          });
        }
        if(kind==='code_blank'||kind==='fix')item.code=text(q.code,at+'代码',65536,false).replace(/\r\n?/g,'\n');
        if(kind==='code_blank'){
          item.blanks=[];var seen=Object.create(null);
          list(q.blanks,at+'空位',20).forEach(function(b,k){var p=at+'空位'+(k+1);if(!fields(b,['num','answers'],p))return;
            if(!Number.isInteger(b.num)||b.num<1||b.num>999||seen[b.num])fail(p,'空位编号须为1至999的唯一整数');seen[b.num]=true;
            var answers=list(b.answers,p+'候选',20).map(function(a){return text(a,p+'答案',1000,false);});item.blanks.push({num:b.num,answers:answers});
          });
          var markers=Array.from(new Set((item.code.match(/___\d+___/g)||[]).map(function(s){return Number(s.slice(3,-3));})));
          if(JSON.stringify(markers)!==JSON.stringify(item.blanks.map(function(b){return b.num;})))fail(at+'代码','___编号___须按首次出现顺序与blanks编号完整对应');
          if(q.blank_analysis!==undefined)item.blank_analysis=list(q.blank_analysis,at+'逐空解析',20,0).map(function(a){if(!fields(a,['num','explanation'],at+'逐空解析'))return {};if(!seen[a.num])fail(at,'逐空解析编号不存在');return {num:a.num,explanation:text(a.explanation,at+'逐空解析',20000,false)};});
          ['pitfall','legacy_note'].forEach(function(k){if(q[k]!==undefined)item[k]=text(q[k],at+k,20000,true);});
        }else if(kind==='fix'){
          item.faults=[];var lines=item.code.split('\n'),seen=Object.create(null);
          list(q.faults,at+'错处',30).forEach(function(f,k){var p=at+'错处'+(k+1);if(!fields(f,['line','original','fixed','reason','alternatives'],p))return;
            var original=text(f.original,p+'原行',10000,false),fixed=text(f.fixed,p+'参考行',10000,false);
            if(!Number.isInteger(f.line)||f.line<1||f.line>lines.length||seen[f.line]||lines[f.line-1]!==original)fail(p,'错行须唯一且与代码指定行完全对应');seen[f.line]=true;
            if(/[\r\n]/.test(original)||/[\r\n]/.test(fixed))fail(p,'参考改法须保持单行');
            var fault={line:f.line,original:original,fixed:fixed,reason:text(f.reason,p+'原因',4000,false)};
            if(f.alternatives!==undefined)fault.alternatives=list(f.alternatives,p+'等价行',20,0).map(function(a){if(!fields(a,['code','reason','category'],p+'等价行'))return {};var code=text(a.code,p+'等价代码',10000,false);if(/[\r\n]/.test(code))fail(p,'等价行不能换行');return {code:code,reason:text(a.reason,p+'等价依据',4000,false),category:a.category===undefined?'':text(a.category,p+'分类',100,true)};});
            item.faults.push(fault);
          });
          if(item.language!=='python')item.tests=list(q.tests,at+'测试点',200,0).map(function(t){if(!fields(t,['stdin','expect','source','compare'],at+'测试点'))return {};var compare=t.compare===undefined?'exact':t.compare;if(['exact','contains'].indexOf(compare)<0)fail(at,'测试比较仅支持exact或contains');return {stdin:text(t.stdin,at+'输入',16384,true),expect:text(t.expect,at+'预期输出',65536,true),source:t.source===undefined?'题包提供':text(t.source,at+'测试来源',200,true),compare:compare};});
          if(q.quirks!==undefined&&q.quirks!==null){
            var v=q.quirks;fields(v,['encodingSensitive','executionEncoding','unjudgeable','droppedTests'],at+'限制');item.quirks={};
            if(v.executionEncoding!==undefined){
              if(['gbk','utf-8'].indexOf(v.executionEncoding)<0)fail(at+'执行编码','仅支持gbk或utf-8');
              else item.quirks.executionEncoding=v.executionEncoding;
            }
            if(v.encodingSensitive!==undefined)item.quirks.encodingSensitive=text(v.encodingSensitive,at+'编码限制',10000,false);
            if(v.unjudgeable!==undefined){fields(v.unjudgeable,['reason','scope'],at+'运行限制');if(v.unjudgeable.scope!=='run')fail(at,'限制scope仅支持run');item.quirks.unjudgeable={reason:text(v.unjudgeable.reason,at+'限制原因',10000,false),scope:'run'};}
            if(v.droppedTests!==undefined)item.quirks.droppedTests=list(v.droppedTests,at+'历史测试记录',200,0).map(function(t){if(!fields(t,['stdin','expect','source','paperExpect'],at+'历史测试'))return {};return {stdin:text(t.stdin,at+'历史输入',16384,true),expect:text(t.expect,at+'历史输出',65536,true),source:text(t.source,at+'来源',200,true),paperExpect:t.paperExpect==null?null:text(t.paperExpect,at+'原稿输出',65536,true)};});
          }else item.quirks=null;
        }else{
          item.language=q.language===undefined?'c':q.language;if(['c','python'].indexOf(item.language)<0)fail(at+'语言','仅支持 c 或 python');
          if(q.title!==undefined)item.title=text(q.title,at+'标题',100,false);
          item.starter=text(q.starter,at+'初始代码',65536,true);item.input=text(q.input,at+'输入说明',10000,false);item.output=text(q.output,at+'输出说明',10000,false);item.rangeNote=q.rangeNote===undefined?'':text(q.rangeNote,at+'范围',10000,true);
          item.examples=list(q.examples,at+'样例',10,0).map(function(t){if(!fields(t,['stdin','stdout','id','kind'],at+'样例'))return {};var meta={};['id','kind'].forEach(function(k){if(t[k]!==undefined)meta[k]=text(t[k],at+'样例'+k,120,false);});return Object.assign(meta,{stdin:text(t.stdin,at+'输入',16384,true),stdout:text(t.stdout,at+'输出',65536,true)});});
          item.tests=executableTests();
          if(q.provenance!==undefined)item.provenance=text(q.provenance,at+'溯源',20000,true);
          delete item.code;
        }
        if(kind!=='program'&&item.language==='python')item.tests=executableTests();
        if(q.structureRule!==undefined){if(input.version<8||kind!=='fix'||item.language!=='python'||!q.structureRule||Array.isArray(q.structureRule)||Object.keys(q.structureRule).length!==1||q.structureRule.mode!=='statementLayout')fail(at,'结构规则仅支持版本8 Python改错 statementLayout');else item.structureRule={mode:'statementLayout'};}
        if(q.manualReview!==undefined){if(input.version<7||item.language!=='python'||item.grading!=='parts'||typeof q.manualReview!=='boolean')fail(at,'人工复核仅用于版本7 Python parts填空改错');else if(q.manualReview)item.manualReview=true;}
        if(item.grading==='parts'){
          var count=kind==='code_blank'?item.blanks.length:item.faults.length;
          if(count>8||item.tests.length>8||(count+2)*item.tests.length>24)fail(at,'部分分最多8个空/处、8个测试点，最坏计划最多24次测试点运行；请缩小用例组合');
          if(item.pythonLibraries&&item.pythonLibraries.some(function(id){return id==='jieba'||id==='jieba-small';})&&(count+2)*item.tests.length>12)fail(at,'分词库部分分题最坏计划最多12次测试点运行，请缩小组合以控制准备时间');
          var reference=item.code;
          if(kind==='code_blank'){
            item.blanks.forEach(function(b){if(b.answers.some(function(a){return /[\r\n]/.test(a);}))fail(at,'部分分的参考填写须为单行');});
            reference=reference.replace(/___(\d+)___/g,function(_,n){var b=item.blanks.find(function(b){return b.num===Number(n);});return b?b.answers[0]:'';});
          }else{
            var refLines=reference.split('\n');item.faults.forEach(function(f){
              function stripped(s){return s.replace(/#\s*\*{3,}\s*$/,'').trimEnd();}
              if(stripped(f.fixed)===stripped(f.original))fail(at,'部分分参考改法不能仅添加标记或末尾空白');
              refLines[f.line-1]=f.fixed+(item.requireMarker&&!/#\s*\*{3,}\s*$/.test(f.fixed)?' #****':'');
            });reference=refLines.join('\n');
          }
          if(new TextEncoder().encode(reference).length>65536)fail(at,'部分分参考程序超过64KiB');
        }
        normalized[i][j]=item;
        var placeholder={};['num','stem','topic','tags','analysis','images','points'].forEach(function(k){if(q[k]!==undefined)placeholder[k]=q[k];});
        placeholder.type='single';placeholder.options={A:'格式校验占位',B:'格式校验占位'};placeholder.answer='A';return placeholder;
      });
    });
    var result=baseCheck(synthetic);if(!result.ok)return result;
    result.pack.format='cquiz-study-pack';result.pack.version=input.version;
    result.pack.papers.forEach(function(p,i){p.questions=p.questions.map(function(q,j){var code=normalized[i][j];if(!code)return q;delete q.options;delete q.answer;return Object.assign(q,code);});});
    result.summary.programQuestions=0;result.summary.total=0;result.pack.papers.forEach(function(p){
      if(input.version>=5&&new Set(p.questions.filter(function(q){return q.language==='python';}).map(function(q){return JSON.stringify(q.pythonLibraries);})).size>8)fail(p.title,'单卷最多8种Python库配置');
      p.questions.forEach(function(q){if(q.type==='program')result.summary.programQuestions++;else result.summary.total+=Math.round((q.points===undefined?p.pointsPerQuestion:q.points)*100);});});result.summary.total/=100;
    return errors.length?{ok:false,errors:errors}:result;
  }
  function papers(pack,basePapers){
    var objective=Object.assign({},pack,{format:'cquiz-objective-pack',version:3,papers:pack.papers.map(function(p){return Object.assign({},p,{questions:p.questions.filter(function(q){return !codeType(q.type);})});})});
    var out=basePapers(objective);
    out.forEach(function(p,i){var source=pack.papers[i];p.codeBlankQuestions=[];p.fixQuestions=[];p.programQuestions=[];
      source.questions.forEach(function(q){if(!codeType(q.type))return;var points=q.points===undefined?source.pointsPerQuestion:q.points,imgs={names:q.images.map(function(im){return im.name;}),data:q.images.map(function(im){return im.data;})};
        var item={num:q.num,stem:q.stem,topic:q.topic,tags:q.tags,analysis:q.analysis,imgs:imgs};
        if(q.language==='python'&&pack.version>=5){
          item.pythonLibraries=libraries().normalize(q.pythonLibraries);item.environmentId=libraries().environment(item.pythonLibraries);
          item.scoringId=(pack.version>=8?'py-v8:':pack.version>=7?'py-v7:':pack.version>=6?'py-v6:':'py-v5:')+fingerprint(JSON.stringify([q.type,q.grading,q.code,q.blanks,q.faults,!!q.requireMarker,points,item.environmentId,q.tests].concat(pack.version>=7?[!!q.manualReview]:[]).concat(pack.version>=8?[q.structureRule||null]:[])));if(q.manualReview===true)item.manualReview=true;if(q.structureRule)item.structureRule=q.structureRule;
        }
        if(q.language==='python'){item.language='python';item.grading=q.grading;if(q.grading==='parts')item.rubricId=rubricId(q,points)+(item.scoringId?':'+item.scoringId:'');item.requireMarker=q.requireMarker;item.tests=q.tests.map(function(test){return test.inputFiles||test.outputFiles?Object.assign({},test,{fileProtocol:pack.version>=5?4:3}):test;});}
        if(q.type==='code_blank'){Object.assign(item,{code:q.code,blankNums:q.blanks.map(function(b){return b.num;}),answers:q.blanks.map(function(b){return b.answers.slice();}),per:points/q.blanks.length,total:points,pitfall:q.pitfall||'',legacy_note:q.legacy_note||'',blank_analysis:q.blank_analysis||[]});p.codeBlankQuestions.push(item);}
        else if(q.type==='fix'){Object.assign(item,{paper:p.id,key:p.id+'#x'+q.num,id:source.title+' 改错'+q.num,no:q.num,code:q.code,original:q.code,codeStart:1,faults:q.faults,tests:item.tests||q.tests,quirks:q.quirks,errorCount:q.faults.length,fixScore:points,fixPer:points/q.faults.length});p.fixQuestions.push(item);}
        else {Object.assign(item,{id:p.id+'#p'+q.num,language:q.language||'c',points:points,title:q.title||source.title+' · '+q.stem,statement:q.stem,input:q.input,output:q.output,rangeNote:q.rangeNote,starter:q.starter,examples:q.examples,tests:q.tests.map(function(test){return pack.version>=2&&q.language==='python'&&(test.inputFiles||test.outputFiles)?Object.assign({},test,{fileProtocol:pack.version>=5?4:Math.min(pack.version,3)}):test;})});p.programQuestions.push(item);}
      });
      if(p.codeBlankQuestions.length)p.blankQuestions=(p.blankQuestions||[]).concat(p.codeBlankQuestions);
      p.practiceOrder=source.questions.map(function(q){return q.type==='program'?{num:'p'+q.num,program:true}:q.type==='code_blank'||q.type==='blank'?{num:'b'+q.num,blank:true}:q.type==='fix'?{num:'x'+q.num,fix:true}:{num:q.num};});
      p.questionOrder=source.questions.filter(function(q){return q.type!=='program';}).map(function(q){return q.type==='code_blank'||q.type==='blank'?{num:'b'+q.num,blank:true}:q.type==='fix'?{num:'x'+q.num,fix:true}:{num:q.num};});
    });return out;
  }
  return {check:check,papers:papers,codeType:codeType,testFiles:testFiles,fingerprint:fingerprint};
})();
if(typeof module==='object'&&module.exports)module.exports=StudyPackSchema;
