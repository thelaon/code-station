/* Fixed offline library profiles and database comparison rules. */
var PythonLibraries=(function(){
  'use strict';
  var records=[{"id":"sqlite3","version":"1.0.0","resource":"res-py-addon-sqlite3","file":"sqlite3-1.0.0-cp313-cp313-pyodide_2025_0_wasm32.whl","sha256":"aab7214b987a3803fca283a8221e4b9d3274abc05d0cf506ea1a2ae7e09e3bf0","bytes":566301,"package":{"name":"sqlite3","version":"1.0.0","file_name":"sqlite3-1.0.0-cp313-cp313-pyodide_2025_0_wasm32.whl","sha256":"aab7214b987a3803fca283a8221e4b9d3274abc05d0cf506ea1a2ae7e09e3bf0","depends":[],"imports":["sqlite3","_sqlite3"],"install_dir":"site","package_type":"cpython_module","unvendored_tests":false}},{"id":"lzma","version":"1.0.0","resource":"res-py-addon-lzma","file":"lzma-1.0.0-cp313-cp313-pyodide_2025_0_wasm32.whl","sha256":"2489604bcd9446eb1a40be1fcd8a989d0985499a0cb350fc6593aa626b27a05e","bytes":75713,"package":{"name":"lzma","version":"1.0.0","file_name":"lzma-1.0.0-cp313-cp313-pyodide_2025_0_wasm32.whl","sha256":"2489604bcd9446eb1a40be1fcd8a989d0985499a0cb350fc6593aa626b27a05e","depends":[],"imports":["lzma","_lzma"],"install_dir":"site","package_type":"cpython_module","unvendored_tests":false}},{"id":"tzdata","version":"2025.3","resource":"res-py-addon-tzdata","file":"tzdata-2025.3-py2.py3-none-any.whl","sha256":"39db9ad12044be29b71e3ab24b905956fca75ae6fb25f9bc2062043c293d0f50","bytes":348521,"package":{"name":"tzdata","version":"2025.3","file_name":"tzdata-2025.3-py2.py3-none-any.whl","sha256":"39db9ad12044be29b71e3ab24b905956fca75ae6fb25f9bc2062043c293d0f50","depends":[],"imports":["tzdata"],"install_dir":"site","package_type":"package","unvendored_tests":false}},{"id":"numpy","version":"2.2.5","resource":"res-py-addon-numpy","file":"numpy-2.2.5-cp313-cp313-pyodide_2025_0_wasm32.whl","sha256":"6eaab6a7bb658d71ebe702911a3deab715323642462eb41b65565ca6a7cc23f1","bytes":3103966,"package":{"name":"numpy","version":"2.2.5","file_name":"numpy-2.2.5-cp313-cp313-pyodide_2025_0_wasm32.whl","sha256":"6eaab6a7bb658d71ebe702911a3deab715323642462eb41b65565ca6a7cc23f1","depends":[],"imports":["numpy"],"install_dir":"site","package_type":"package","unvendored_tests":false}},{"id":"jieba","version":"0.42.1","resource":"res-py-addon-jieba","file":"jieba-0.42.1-py3-none-any.whl","sha256":"6fa43bbdda63a433ca936a51a2874201ba8e354b3ffb13770ac4bafbd90e99c6","bytes":7284828,"package":{"name":"jieba","version":"0.42.1","file_name":"jieba-0.42.1-py3-none-any.whl","sha256":"6fa43bbdda63a433ca936a51a2874201ba8e354b3ffb13770ac4bafbd90e99c6","depends":[],"imports":["jieba"],"install_dir":"site","package_type":"package","unvendored_tests":false},"dictionarySha256":"7197c3211ddd98962b036cdf40324d1ea2bfaa12bd028e68faa70111a88e12a8"},{"id":"jieba-small","version":"0.42.1-small","resource":"res-py-addon-jieba-small","file":"dict.txt.small","sha256":"479cf8cc37e78bc908ae330d9153375547d4ff7f7d03a1ac4d4908d3677ff664","bytes":1552161,"dictionarySha256":"479cf8cc37e78bc908ae330d9153375547d4ff7f7d03a1ac4d4908d3677ff664","requires":["jieba"]}];
  function normalize(value){
    if(value===undefined)return [];
    if(!Array.isArray(value)||value.length>5||value.some(function(v){return typeof v!=='string'||!records.some(function(r){return r.id===v;});})||new Set(value).size!==value.length)throw new Error('Python 库清单须为不重复的固定库标识，最多5项');
    if(value.includes('jieba')&&value.includes('jieba-small'))throw new Error('同一题不能同时选择两种 jieba 词典');
    return value.slice().sort();
  }
  function selected(value){var ids=normalize(value);ids.slice().forEach(function(id){var r=records.find(function(r){return r.id===id;});(r.requires||[]).forEach(function(dep){if(!ids.includes(dep))ids.push(dep);});});return ids.sort().map(function(id){return records.find(function(r){return r.id===id;});});}
  function environment(value){var found=selected(value);return 'py313-libs-v1:'+found.map(function(r){return r.id+'@'+r.version+':'+r.sha256+(r.dictionarySha256?':'+r.dictionarySha256:'');}).join(';');}
  function stamp(q,record){if(q.scoringId){record.scoringId=q.scoringId;record.environmentId=q.environmentId;}return record;}
  function validRecord(q,record){return !q.scoringId||record.scoringId===q.scoringId&&record.environmentId===q.environmentId;}
  function cell(value){
    if(value===null||typeof value==='string'&&new TextEncoder().encode(value).length<=4096)return true;
    if(typeof value==='number')return Number.isFinite(value)&&(!Number.isInteger(value)||Number.isSafeInteger(value));
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==1)return false;
    if(typeof value.blob==='string'){try{return value.blob.length<=87384&&btoa(atob(value.blob))===value.blob;}catch(e){return false;}}
    if(typeof value.integer==='string'&&/^-?(?:0|[1-9]\d{0,18})$/.test(value.integer)){
      try{var n=BigInt(value.integer);return n>=-9223372036854775808n&&n<=9223372036854775807n&&(n>9007199254740991n||n< -9007199254740991n);}catch(e){return false;}
    }
    return false;
  }
  function databaseChecks(value,files,libraries,fileProtocol){
    if(value===undefined)return undefined;
    function error(){throw new Error('数据库核对须使用版本5、sqlite3和声明的输出文件；最多8个数据库、每库8张表、每表16列/256行，预期合计64KiB');}
    if(fileProtocol!==4||!normalize(libraries).includes('sqlite3')||!Array.isArray(value)||!value.length||value.length>8||new TextEncoder().encode(JSON.stringify(value)).length>65536)error();
    var names=new Set();
    function name(s){return typeof s==='string'&&!!s.length&&s.length<=128&&!s.includes('\0');}
    return value.map(function(db){
      if(!db||typeof db!=='object'||Object.keys(db).sort().join(',')!=='file,tables'||!Array.isArray(files)||!files.some(function(f){return f.name===db.file;})||names.has(db.file)||!Array.isArray(db.tables)||!db.tables.length||db.tables.length>8)error();names.add(db.file);
      var tables=new Set();
      return {file:db.file,tables:db.tables.map(function(t){
        if(!t||typeof t!=='object'||Object.keys(t).sort().join(',')!=='columns,name,rows'||!name(t.name)||/^sqlite_/i.test(t.name)||tables.has(t.name)||!Array.isArray(t.columns)||!t.columns.length||t.columns.length>16||!t.columns.every(name)||new Set(t.columns).size!==t.columns.length||!Array.isArray(t.rows)||t.rows.length>256||!t.rows.every(function(row){return Array.isArray(row)&&row.length===t.columns.length&&row.every(cell);}))error();
        tables.add(t.name);return {name:t.name,columns:t.columns.slice(),rows:JSON.parse(JSON.stringify(t.rows))};
      })};
    });
  }
  function sortedRows(rows){return rows.map(function(row){return JSON.stringify(row);}).sort();}
  function compareDatabase(expected,actual){
    if(!actual||actual.file!==expected.file||actual.error||!Array.isArray(actual.tables)||actual.tables.length!==expected.tables.length)return false;
    return expected.tables.every(function(t,i){var a=actual.tables[i];return a&&a.name===t.name&&!a.error&&JSON.stringify(a.columns)===JSON.stringify(t.columns)&&Array.isArray(a.rows)&&JSON.stringify(sortedRows(a.rows))===JSON.stringify(sortedRows(t.rows));});
  }
  return {normalize:normalize,selected:selected,environment:environment,stamp:stamp,validRecord:validRecord,databaseChecks:databaseChecks,compareDatabase:compareDatabase,records:function(){return JSON.parse(JSON.stringify(records));}};
})();
if(typeof module==='object'&&module.exports)module.exports=PythonLibraries;
