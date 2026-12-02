/* Self-authored SQLite behavior checks, independent of third-party questions. */
const db=(rows,columns=['n'])=>[{file:'result.db',tables:[{name:'t',columns,rows}]}];
const create=(setup,tail='')=>'import sqlite3\nc=sqlite3.connect("result.db")\n'+setup+'\nc.commit();c.close()\n'+tail;
const cases=[
 {id:'DB-FULL',code:create('c.execute("create table t(n integer)")\nc.executemany("insert into t values(?)",[(1,),(2,)])'),expected:db([[1],[2]]),good:true},
 {id:'DB-REVERSED',code:create('c.execute("create table t(n integer)")\nc.executemany("insert into t values(?)",[(2,),(1,)])'),expected:db([[1],[2]]),good:true},
 {id:'DB-DUPLICATES',code:create('c.execute("create table t(n integer)")\nc.executemany("insert into t values(?)",[(1,),(1,)])'),expected:db([[1],[2]]),good:false},
 {id:'DB-NULL-TEXT',code:create('c.execute("create table t(n)")\nc.executemany("insert into t values(?)",[(None,),("",),("中文",)])'),expected:db([[null],[''],['中文']]),good:true},
 {id:'DB-TYPED',code:create('c.execute("create table t(n)")\nc.executemany("insert into t values(?)",[(1,),("1",),(1.25,)])'),expected:db([[1],['1'],[1.25]]),good:true},
 {id:'DB-NUMERIC-TEXT-WRONG',code:create('c.execute("create table t(n text)")\nc.execute("insert into t values(?)",("1",))'),expected:db([[1]]),good:false},
 {id:'DB-BLOB-BIGINT',code:create('c.execute("create table t(n,b)")\nc.execute("insert into t values(?,?)",(9223372036854775807,bytes([0,255])))'),expected:db([[{integer:'9223372036854775807'},{blob:'AP8='}]],['n','b']),good:true},
 {id:'DB-ASCII-NAMES',code:create('c.execute("create table T(N integer)")\nc.execute("insert into T values(42)")'),expected:db([[42]]),good:true},
 {id:'DB-MISSING-COLUMN',code:create('c.execute("create table t(wrong integer)")\nc.execute("insert into t values(42)")'),expected:db([['n']]),good:false},
 {id:'DB-MISSING-TABLE',code:create('c.execute("create table wrong(n)")'),expected:db([]),good:false},
 {id:'DB-EMPTY',code:create('c.execute("create table t(n)")'),expected:db([]),good:true},
 {id:'DB-VIEW',code:create('c.execute("create view t as select 42 as n")'),expected:db([[42]]),good:false},
 {id:'DB-CORRUPT',code:'open("result.db","wb").write(b"not sqlite")',expected:db([]),good:false},
 {id:'DB-MISSING',code:'pass',expected:db([]),good:false},
 {id:'DB-ROW-LIMIT',code:create('c.execute("create table t(n)")\nc.executemany("insert into t values(?)",[(i,) for i in range(257)])'),expected:db([]),good:false},
 {id:'DB-MODULE-POISON',code:create('c.execute("create table t(n)")\nc.execute("insert into t values(7)")','sqlite3.connect=lambda *a,**k: None\nimport json\njson.loads=lambda s: []'),expected:db([[42]]),good:false},
 {id:'DB-ALTERNATIVE-LAYOUT',code:create('c.execute("PRAGMA page_size=1024")\nc.execute("create table t(extra,n integer)")\nc.execute("insert into t values(99,42)")'),expected:db([[42]]),good:true},
 {id:'DB-QUOTE-NAME',code:create('c.execute(\'create table t("a""b")\')\nc.execute("insert into t values(42)")'),expected:db([[42]],['a"b']),good:true},
 {id:'DB-LARGE-CHINESE',code:create('c.execute("create table t(n text,i integer)")\nc.executemany("insert into t values(?,?)",[("中"*140,i) for i in range(100)])'),expected:db(Array.from({length:100},(_,i)=>['中'.repeat(140),i]),['n','i']),good:true},
];
const record={num:1,type:'program',language:'python',pythonLibraries:['sqlite3'],title:'数据库核对',stem:'在result.db的t表写入1和2。',topic:'SQLite',tags:['自编测试'],analysis:'测试数据为自编。',starter:'# 编写Python\n',input:'无',output:'指定数据库表数据',examples:[],tests:[{id:'a',stdin:'',stdout:'',outputFiles:[{name:'result.db',data:''}],databaseChecks:db([[1],[2]])}]};
const pack={format:'cquiz-study-pack',version:5,id:'python-libraries',revision:1,title:'库接入自编测试',source:'独立编写，不含外部题目。',papers:[{id:'main',title:'数据库',year:null,code:'LIB',pointsPerQuestion:10,questions:[record]}]};
const fixOriginal='print(sqlite3.connect(":memory:").execute("select 0").fetchone()[0])';
const fixCorrect='print(sqlite3.connect(":memory:").execute("select 42").fetchone()[0])';
pack.papers.push({id:'parts',title:'库与部分分',year:null,code:'LIBPARTS',pointsPerQuestion:10,questions:[
 {num:1,type:'code_blank',language:'python',pythonLibraries:['sqlite3'],grading:'parts',stem:'补齐SQL查询使其输出42。',topic:'SQLite',tags:['自编测试'],analysis:'使用42。',code:'import sqlite3\nprint(sqlite3.connect(":memory:").execute("select ___1___").fetchone()[0])',blanks:[{num:1,answers:['42']}],tests:[{id:'a',stdin:'',stdout:'42\n'}]},
 {num:2,type:'fix',language:'python',pythonLibraries:['sqlite3'],grading:'parts',requireMarker:true,stem:'将查询改为输出42。',topic:'SQLite',tags:['自编测试'],analysis:'使用42。',code:'import sqlite3\n'+fixOriginal,faults:[{line:2,original:fixOriginal,fixed:fixCorrect,reason:'查询常量42。'}],tests:[{id:'a',stdin:'',stdout:'42\n'}]}
]});
module.exports={cases,pack,db,create,fixCorrect};
