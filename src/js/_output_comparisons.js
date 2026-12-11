/* Declarative comparison runs outside the student's interpreter. */
var OutputComparisons=(function(){
  'use strict';
  var encoder=new TextEncoder(),DECIMAL=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  function error(message){throw new Error('结果比较规则：'+message);}
  function decimal(text){
    if(typeof text!=='string'||text.length>256||!DECIMAL.test(text))return null;
    var parts=text.replace(/^[+-]/,'').split(/[eE]/),exp=parts[1]?Number(parts[1]):0;
    if(!Number.isSafeInteger(exp)||Math.abs(exp)>1000)return null;
    var dot=parts[0].indexOf('.'),scale=(dot<0?0:parts[0].length-dot-1)-exp;
    return {value:BigInt((text[0]==='-'?'-':'')+parts[0].replace('.','')),scale:scale};
  }
  function magnitude(n){return n<0n?-n:n;}
  function at(n,scale){return n.value*10n**BigInt(scale-n.scale);}
  function close(a,b,rule){
    var absolute=decimal(String(rule.absTolerance)),relative=decimal(String(rule.relTolerance));
    var limit={value:magnitude(b.value)*relative.value,scale:b.scale+relative.scale};
    var scale=Math.max(a.scale,b.scale,absolute.scale,limit.scale);
    var difference=magnitude(at(a,scale)-at(b,scale));
    return difference<=at(absolute,scale)||difference<=at(limit,scale);
  }
  function fields(value,allowed){
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(function(k){return !allowed.includes(k);}))error('字段无效或含未知选项');
  }
  var CLASS=Object.freeze({upper:/^[A-Z]$/,lower:/^[a-z]$/,digit:/^[0-9]$/});
  function normalize(value,file){
    if(value&&value.mode==='textCondition'){
      if(file)error('文本条件仅支持标准输出');
      fields(value,['mode','length','alphabet','requiredClasses']);
      if(!Number.isInteger(value.length)||value.length<1||value.length>256)error('文本长度须为1至256个Unicode码点');
      if(typeof value.alphabet!=='string'||value.alphabet.length>1024)error('字符表无效');
      var chars=Array.from(value.alphabet),classes=value.requiredClasses===undefined?[]:value.requiredClasses;
      if(!chars.length||chars.length>256||new Set(chars).size!==chars.length||chars.some(function(c){return /[\x00-\x1f\x7f-\x9f\u2028\u2029\uD800-\uDFFF]/u.test(c);}))error('字符表须包含1至256个不同的可用字符，不含换行或控制字符');
      if(!Array.isArray(classes)||classes.length>3||new Set(classes).size!==classes.length||classes.some(function(c){return typeof c!=='string'||!Object.hasOwn(CLASS,c);})||classes.length>value.length)error('字符类别只允许不重复的ASCII大写、小写、数字');
      if(classes.some(function(c){return !chars.some(function(ch){return CLASS[c].test(ch);});}))error('必需字符类别不在字符表内');
      return {mode:'textCondition',length:value.length,alphabet:chars.slice().sort().join(''),requiredClasses:classes.slice().sort()};
    }
    var allowed=['mode','absTolerance','relTolerance'];
    if(file)allowed.push('file','encoding');
    if(value&&value.mode==='csv')allowed.push('numericColumns','headerRows');
    fields(value,allowed);
    if(!['numeric','json','csv'].includes(value.mode)||file&&value.mode!=='csv')error('控制台支持numeric/json/csv，文件本批仅支持csv');
    var result={mode:value.mode,absTolerance:value.absTolerance===undefined?0:value.absTolerance,relTolerance:value.relTolerance===undefined?0:value.relTolerance};
    if(typeof result.absTolerance!=='number'||!Number.isFinite(result.absTolerance)||result.absTolerance<0||result.absTolerance>1000000||typeof result.relTolerance!=='number'||!Number.isFinite(result.relTolerance)||result.relTolerance<0||result.relTolerance>1)error('绝对误差须为0至1000000，相对误差须为0至1的有限数值');
    if(value.mode==='csv'){
      result.numericColumns=value.numericColumns===undefined?[]:value.numericColumns;
      result.headerRows=value.headerRows===undefined?0:value.headerRows;
      if(!Array.isArray(result.numericColumns)||result.numericColumns.length>16||result.numericColumns.some(function(n){return !Number.isInteger(n)||n<0||n>15;})||new Set(result.numericColumns).size!==result.numericColumns.length||![0,1].includes(result.headerRows))error('CSV数值列使用不重复的0至15列号，表头行数为0或1');
      result.numericColumns=result.numericColumns.slice().sort(function(a,b){return a-b;});
      if(!result.numericColumns.length&&(result.absTolerance||result.relTolerance))error('CSV容差须指定数值列');
    }
    if(file){
      if(typeof value.file!=='string'||!value.file)error('缺少输出文件名');result.file=value.file;
      result.encoding=value.encoding===undefined?'utf-8':value.encoding;
      if(!['utf-8','gbk','gb18030'].includes(result.encoding))error('文件编码仅支持utf-8/gbk/gb18030');
    }
    return result;
  }
  function bounded(text){if(typeof text!=='string'||encoder.encode(text).length>65536)error('比较内容超过64KiB');}
  function numeric(text){
    bounded(text);var tokens=text.trim()?text.trim().split(/\s+/):[];
    if(!tokens.length||tokens.length>1024)error('数值输出须有1至1024个数值');
    return tokens.map(function(t){var n=decimal(t);if(!n)error('仅接受长度至多256、指数绝对值至多1000的十进制数，不接受NaN或Infinity');return n;});
  }
  function csv(text){
    bounded(text);text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    if(!text)return [];
    var rows=[],row=[],cell='',quoted=false,closed=false,started=false;
    function field(){if(cell.length>4096)error('CSV单元格超过4096字符');row.push(cell);if(row.length>16)error('CSV超过16列');cell='';closed=false;started=false;}
    function line(){if(started||closed||row.length||cell)field();rows.push(row);row=[];if(rows.length>256)error('CSV超过256行');}
    for(var i=0;i<text.length;i++){
      var c=text[i];
      if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
      if(c===','){field();continue;}if(c==='\n'){line();continue;}
      if(closed)error('CSV引号结束后只能接逗号或换行');
      if(c==='"'){if(started)error('CSV未引用字段内含引号');quoted=true;started=true;}else{cell+=c;started=true;}
    }
    if(quoted)error('CSV引号未闭合');
    if(text[text.length-1]!=='\n')line();
    if(rows.some(function(r){return r.length!==rows[0].length;}))error('CSV各行列数须一致');
    return rows;
  }
  function json(text){
    bounded(text);var position=0,count=0;
    function space(){while(/[\x20\t\r\n]/.test(text[position]||'!'))position++;}
    function string(){
      var start=position++;while(position<text.length){var c=text[position++];if(c==='\\'){position++;continue;}if(c==='"')return JSON.parse(text.slice(start,position));}error('JSON字符串未结束');
    }
    function value(depth){
      if(depth>16||++count>4096)error('JSON超过16层或4096个节点');space();var c=text[position];
      if(c==='"')return {type:'string',value:string()};
      if(c==='['||c==='{'){
        position++;var array=c==='[',out=array?[]:Object.create(null),end=array?']':'}';space();
        if(text[position]===end){position++;return {type:array?'array':'object',value:out};}
        while(true){
          space();if(array)out.push(value(depth+1));else{
            if(text[position]!=='"')error('JSON对象键须为字符串');var key=string();space();
            if(Object.prototype.hasOwnProperty.call(out,key))error('JSON对象键重复');
            if(text[position++]!==':')error('JSON缺少冒号');out[key]=value(depth+1);
          }
          space();if(text[position]===end){position++;break;}if(text[position++]!==',')error('JSON缺少分隔符');
        }
        return {type:array?'array':'object',value:out};
      }
      for(var literal of ['true','false','null'])if(text.slice(position,position+literal.length)===literal){position+=literal.length;return {type:literal,value:literal};}
      var match=text.slice(position).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
      if(!match)error('JSON值无效');position+=match[0].length;var number=decimal(match[0]);if(!number)error('JSON数值超出支持范围');return {type:'number',value:number};
    }
    var result=value(0);space();if(position!==text.length)error('JSON尾部存在额外内容');return result;
  }
  function prepare(text,rule){
    if(rule.mode==='numeric')return numeric(text);
    if(rule.mode==='json')return json(text);
    var rows=csv(text);
    if(rule.headerRows>rows.length||rule.numericColumns.some(function(c){return !rows.length||c>=rows[0].length;}))error('CSV表头或数值列超出实际表格');
    rows.forEach(function(row,i){if(i>=rule.headerRows)rule.numericColumns.forEach(function(c){var n=decimal(row[c].trim());if(!n)error('CSV指定数值列内容无效');});});return rows;
  }
  function tree(a,b,rule){
    if(a.type!==b.type)return false;
    if(a.type==='number')return close(a.value,b.value,rule);
    if(a.type==='array')return a.value.length===b.value.length&&a.value.every(function(v,i){return tree(v,b.value[i],rule);});
    if(a.type==='object'){
      var keys=Object.keys(a.value).sort(),other=Object.keys(b.value).sort();
      return JSON.stringify(keys)===JSON.stringify(other)&&keys.every(function(k){return tree(a.value[k],b.value[k],rule);});
    }
    return a.value===b.value;
  }
  function textCondition(text,rule){
    bounded(text);
    var alphabet=new Set(Array.from(rule.alphabet)),chars=Array.from(text.replace(/(?:\r\n|\n)$/, ''));
    return chars.length===rule.length&&chars.every(function(ch){return alphabet.has(ch);})&&rule.requiredClasses.every(function(c){return chars.some(function(ch){return CLASS[c].test(ch);});});
  }
  function compare(actual,expected,value,file){
    var rule=normalize(value,file);
    if(rule.mode==='textCondition'){
      if(expected!=='')error('条件判分的预期输出须留空');
      try{return textCondition(actual,rule);}catch(e){return false;}
    }
    var reference=prepare(expected,rule),candidate;
    try{candidate=prepare(actual,rule);}catch(e){return false;}
    if(rule.mode==='numeric')return candidate.length===reference.length&&candidate.every(function(n,i){return close(n,reference[i],rule);});
    if(rule.mode==='json')return tree(candidate,reference,rule);
    return candidate.length===reference.length&&candidate.every(function(row,i){return row.length===reference[i].length&&row.every(function(cell,j){return i<rule.headerRows||!rule.numericColumns.includes(j)?cell===reference[i][j]:close(decimal(cell.trim()),decimal(reference[i][j].trim()),rule);});});
  }
  function decode(data,encoding){
    var raw=atob(data);return new TextDecoder(encoding,{fatal:true}).decode(Uint8Array.from(raw,function(c){return c.charCodeAt(0);}));
  }
  function validateTest(test){
    if(test.outputCompare===undefined&&test.fileComparisons===undefined)return;
    if(test.comparisonProtocol!==1)error('新比较方式需要comparisonProtocol:1');
    if(test.outputCompare!==undefined){
      if(test.expectedAlternatives!==undefined)error('新比较方式不同时使用候选输出');
      if(test.expectedFiles&&test.checkStdout!==true)error('控制台比较须开启checkStdout');
      var rule=normalize(test.outputCompare);if(rule.mode==='textCondition'){if(test.expected!=='')error('条件判分的预期输出须留空');}else prepare(test.expected,rule);
    }
    if(test.fileComparisons!==undefined){
      if(!Array.isArray(test.fileComparisons)||!test.fileComparisons.length||test.fileComparisons.length>8)error('文件比较规则须为1至8项');var names=new Set();
      test.fileComparisons.forEach(function(v){var r=normalize(v,true),f=(test.expectedFiles||[]).find(function(f){return f.name===r.file;});
        if(!f||names.has(r.file)||(test.databaseChecks||[]).some(function(db){return db.file===r.file;}))error('文件须已声明、不得重复或同时做SQLite检查');names.add(r.file);prepare(decode(f.data,r.encoding),r);
      });
    }
  }
  function fileMatch(actual,expected,rule){
    var r=normalize(rule,true),reference=decode(expected.data,r.encoding),candidate;
    try{candidate=decode(actual.data,r.encoding);}catch(e){return false;}return compare(candidate,reference,r,true);
  }
  function describe(value){
    if(value.mode==='textCondition')return '单行输出条件（'+value.length+'个字符；仅核对字符表'+((value.requiredClasses||[]).length?'和声明的字符类别':'')+'，不验证随机性）';
    var tolerance='绝对误差'+(value.absTolerance||0)+'，相对误差'+(value.relTolerance||0);
    if(value.mode==='numeric')return '数值比较（'+tolerance+'）';
    if(value.mode==='json')return 'JSON结构比较（对象键顺序不限，数组顺序保留；'+tolerance+'）';
    return 'CSV表格比较（保留行列顺序'+((value.numericColumns||[]).length?'；第'+value.numericColumns.map(function(n){return n+1;}).join('、')+'列按数值比较，'+tolerance:'，单元格按文字比较')+'）';
  }
  return {normalize:normalize,validateTest:validateTest,compare:compare,fileMatch:fileMatch,describe:describe};
})();
if(typeof module==='object'&&module.exports)module.exports=OutputComparisons;
