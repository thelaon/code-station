const base={type:'fix',language:'python',pythonLibraries:[],stem:'修改错行以计算闭区间的整数和，保持语句布局。',topic:'AST结构',tags:['自编验证'],analysis:'保持语句布局，并按输入计算区间和。',requireMarker:true,code:'a,b=map(int,input().split())\ntotal=0\nfor i in range(a,b+1):\n    total-=i\nprint(total+1)',faults:[{line:4,original:'    total-=i',fixed:'    total=total+i',reason:'累加'},{line:5,original:'print(total+1)',fixed:'print(total)',reason:'输出结果'}],tests:[{id:'a',stdin:'1 3\n',stdout:'6\n'},{id:'b',stdin:'2 5\n',stdout:'14\n'}],structureRule:{mode:'statementLayout'}};
const pack={format:'cquiz-study-pack',version:8,id:'python-structure',title:'AST结构规则示例',source:'自编验证，不含考试原题',revision:1,papers:[{id:'main',title:'改错结构',code:'AST',pointsPerQuestion:6,questions:[{...base,num:1,grading:'program'},{...base,num:2,grading:'parts',manualReview:true}]}]};
const correct=base.code.replace('    total-=i','    total+=i #****').replace('print(total+1)','print(total) #****');
module.exports={pack,correct,cases:[
 {id:'equivalent-augassign',code:correct,program:true,parts:2},
 {id:'semicolon-addition',code:correct.replace('total+=i #****','total+=i; pass #****'),program:false,parts:0,rule:true},
 {id:'remove-statement',code:correct.replace('print(total) #****','# removed #****'),program:false,parts:0,rule:true},
 {id:'nested-inline-addition',code:correct.replace('    total+=i #****','    if True: total+=i #****'),program:false,parts:0,rule:true},
 {id:'same-layout-wrong-function',code:correct.replace('print(total) #****','print(-total) #****'),program:false,parts:1},
 {id:'syntax-other-part-remains',code:correct.replace('    total+=i #****','    total=( #****'),program:false,parts:1},
 {id:'semicolon-inside-string',code:correct.replace('print(total) #****','print(str(total).replace(";", "")) #****'),program:true,parts:2}
]};
