const base={language:'python',pythonLibraries:[],topic:'人工复核',tags:['自编验证'],analysis:'测试用的参考错误，不是考试原题。'};
const pack={format:'cquiz-study-pack',version:7,id:'manual-review-demo',title:'人工复核示例',source:'独立编写的验证数据',revision:1,papers:[{id:'main',title:'混合评分',code:'A',pointsPerQuestion:10,questions:[
 {...base,num:1,type:'code_blank',grading:'parts',manualReview:true,stem:'输出两数之和',code:'print(___1___ + ___2___)',blanks:[{num:1,answers:['1']},{num:2,answers:['1']}],tests:[{id:'a',stdin:'',stdout:'3\n'}]},
 {...base,num:2,type:'fix',grading:'parts',manualReview:true,requireMarker:true,stem:'改为输出3',code:'print(0)',faults:[{line:1,original:'print(0)',fixed:'print(2)',reason:'故意保留参考错误以验证复核'}],tests:[{id:'a',stdin:'',stdout:'3\n'}]},
 {...base,num:3,type:'program',stem:'输出7',starter:'',input:'无输入',output:'7',examples:[],tests:[{id:'a',stdin:'',stdout:'7\n'}]},
 {num:4,type:'program',language:'c',stem:'输出8',topic:'C兼容',tags:['自编验证'],analysis:'C自动题',starter:'',input:'无输入',output:'8',examples:[],tests:[{id:'a',stdin:'',stdout:'8\n'}]}
]}]};module.exports={pack};
