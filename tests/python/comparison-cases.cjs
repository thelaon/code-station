'use strict';
const cases=[
 {id:'numeric',expected:'0.3\n',rule:{mode:'numeric',absTolerance:1e-9},code:'print(0.1+0.2)',wrong:'print(0.31)'},
 {id:'json',expected:'{"a":[1,2],"n":9007199254740993}\n',rule:{mode:'json'},code:'print(\'{"n":9007199254740993,"a":[1.0,2]}\')',wrong:'print(\'{"n":9007199254740992,"a":[1,2]}\')'},
 {id:'csv',expected:'名称,分数\r\n"甲,乙",1.25\r\n',rule:{mode:'csv',numericColumns:[1],headerRows:1,absTolerance:1e-6},code:'print(\'名称,分数\\n"甲,乙",1.25000001\')',wrong:'print(\'名称,分数\\n"甲,乙",1.251\')'},
 {id:'file',expected:'',files:[{name:'结果.csv',data:Buffer.from('名称,分数\r\n甲,1.25\r\n').toString('base64')}],fileRules:[{file:'结果.csv',mode:'csv',numericColumns:[1],headerRows:1,absTolerance:1e-6,encoding:'utf-8'}],code:'open("结果.csv","w",encoding="utf-8-sig").write("名称,分数\\n甲,1.25000001\\n")',wrong:'open("结果.csv","w",encoding="utf-8").write("名称,分数\\n乙,1.25\\n")'}
];
const pack={format:'cquiz-study-pack',version:6,id:'python-comparisons',revision:1,title:'Python比较规则示例',source:'本项目独立编写',papers:[{id:'main',title:'比较规则',code:'A',pointsPerQuestion:10,questions:cases.map((c,i)=>({num:i+1,type:'program',language:'python',pythonLibraries:[],stem:c.id+'结果比较',topic:'程序判分',tags:['自编示例'],analysis:'按声明规则比较输出。',starter:'',input:'无输入',output:'按题目要求输出',examples:[],tests:[{id:c.id,stdin:'',stdout:c.expected,...(c.rule?{outputCompare:c.rule}:{}),...(c.files?{outputFiles:c.files,fileComparisons:c.fileRules}:{})}]}))}]};
module.exports={cases,pack};
pack.papers[0].questions.push(
 {num:5,type:'code_blank',language:'python',pythonLibraries:[],grading:'parts',stem:'填写两个加数',topic:'浮点部分分',tags:['自编示例'],analysis:'填写0.1与0.2',code:'print(___1___ + ___2___)',blanks:[{num:1,answers:['0.1']},{num:2,answers:['0.2']}],tests:[{id:'blank',stdin:'',stdout:'0.3\n',outputCompare:{mode:'numeric',absTolerance:1e-9}}]},
 {num:6,type:'fix',language:'python',pythonLibraries:[],grading:'parts',requireMarker:true,stem:'改为求和',topic:'浮点改错',tags:['自编示例'],analysis:'使用加法',code:'print(0.1 - 0.2)',faults:[{line:1,original:'print(0.1 - 0.2)',fixed:'print(0.1 + 0.2)',reason:'题目要求求和'}],tests:[{id:'fix',stdin:'',stdout:'0.3\n',outputCompare:{mode:'numeric',absTolerance:1e-9}}]}
);
