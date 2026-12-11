
function categoryDialog(title, caption, kind, items, options){
  options=options||{};
  var M=modalBox(title,true),box=M.box;emptyNode(box);
  box.className+=' category-dialog '+kind+'-panel';box.style.maxWidth='1040px';box.style.overflowY='hidden';animateCategoryClose(M);
  if(PREF.motion!==false && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)){
    M.m.classList.add('category-opening');
    function finishEntry(e){
      if(e.target!==box)return;
      M.m.classList.remove('category-opening');
      box.removeEventListener('animationend',finishEntry);box.removeEventListener('animationcancel',finishEntry);
    }
    box.addEventListener('animationend',finishEntry);box.addEventListener('animationcancel',finishEntry);
  }
  var head=el('div','category-head'),copy=el('div');copy.appendChild(el('small','category-eyebrow',options.eyebrow||(kind==='settings'?'CONTROL PANEL':'FLIGHT MANUAL')));
  copy.appendChild(el('h2',null,title));copy.appendChild(el('p',null,caption));head.appendChild(copy);
  var close=btn('关闭',function(){M.m.requestClose();});close.setAttribute('aria-label','关闭'+title);head.appendChild(close);box.appendChild(head);
  var layout=el('div','category-layout'),nav=el('div','category-nav'),body=el('div','category-body'),tabs=[],panels=[];
  nav.setAttribute('role','tablist');nav.setAttribute('aria-label',title+'分类');nav.setAttribute('aria-orientation','vertical');
  items.forEach(function(item,i){
    var tab=btn(item[1],function(){activate(i);}),panel=el('section','category-section');tab.setAttribute('role','tab');
    tab.id=kind+'-tab-'+item[0];panel.id=kind+'-section-'+item[0];tab.setAttribute('aria-controls',panel.id);panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);panel.tabIndex=0;
    var num=el('small',null,('0'+(i+1)).slice(-2));num.setAttribute('aria-hidden','true');tab.insertBefore(num,tab.firstChild);
    tab.onkeydown=function(e){var at=i;if(e.key==='ArrowDown'||e.key==='ArrowRight')at=(i+1)%items.length;else if(e.key==='ArrowUp'||e.key==='ArrowLeft')at=(i+items.length-1)%items.length;else if(e.key==='Home')at=0;else if(e.key==='End')at=items.length-1;else return;e.preventDefault();activate(at);tabs[at].focus();};
    tabs.push(tab);panels.push(panel);nav.appendChild(tab);body.appendChild(panel);
  });
  var activeIndex=-1;
  function activate(index){var animate=activeIndex>=0&&activeIndex!==index&&categoryMotionEnabled();activeIndex=index;tabs.forEach(function(t,i){t.setAttribute('aria-selected',String(i===index));t.tabIndex=i===index?0:-1;panels[i].classList.remove('category-section-enter');panels[i].hidden=i!==index;});body.scrollTop=0;if(animate){panels[index].classList.add('category-section-enter');}
    if(options.renderPanel&&!panels[index].firstChild)options.renderPanel(panels[index],items[index][0]);
    if(nav.scrollWidth>nav.clientWidth){var n=nav.getBoundingClientRect(),t=tabs[index].getBoundingClientRect();nav.scrollLeft+=t.left<n.left?t.left-n.left:t.right>n.right?t.right-n.right:0;}
  }
  panels.forEach(function(panel){panel.addEventListener('animationend',function(e){if(e.target===panel)panel.classList.remove('category-section-enter');});});
  layout.appendChild(nav);layout.appendChild(body);box.appendChild(layout);activate(0);
  return {m:M.m,box:box,panels:panels,select:function(id){var at=items.map(function(x){return x[0];}).indexOf(id);if(at>=0)activate(at);}};
}
function settingsToggle(ctl,label,get,set){
  var input=el('input');input.type='checkbox';input.checked=!!get();input.setAttribute('role','switch');input.setAttribute('aria-label',label);
  var wrap=el('label','settings-switch'),track=el('span','settings-switch-track'),state=el('span','settings-switch-state');track.setAttribute('aria-hidden','true');state.textContent=input.checked?'已开启':'已关闭';
  input.onchange=function(){set(input.checked);state.textContent=input.checked?'已开启':'已关闭';};wrap.appendChild(input);wrap.appendChild(track);wrap.appendChild(state);ctl.appendChild(wrap);return input;
}
function settingsNumber(row,get,set,min,max,step,unit){
  var input=el('input');input.type='number';input.min=String(min);input.max=String(max);input.step=String(step);input.value=String(get());input.setAttribute('aria-label',row.row.children[0].textContent);
  input.onchange=function(){var n=Number(input.value);if(!Number.isFinite(n)||input.value==='')n=get();n=Math.max(min,Math.min(max,Math.round(n/step)*step));set(n);input.value=String(get());};
  row.ctl.appendChild(input);if(unit)row.ctl.appendChild(el('span','settings-unit',unit));return input;
}
function openSettings(initial){
  var M=categoryDialog('设置','选择要调整的设置，修改会自动保存。','settings',[['display','界面与阅读'],['practice','答题习惯'],['review','复习计划'],['data','题库与数据'],['help','帮助与关于'],['licenses','第三方许可']]);
  var s1=secOf(M.panels[0],'界面与阅读');
  var visual=rowOf(s1,'界面风格','默认界面方便阅读；航天档案使用复古纸张、切面星球和轨道装饰。');visual.ctl.classList.add('settings-style-options');
  function refreshView(){if(VIEW==='home')renderHome();else if(VIEW==='stats')renderStats();else if(VIEW==='review')renderReview();else if(VIEW==='result')renderResult();}
  segCtl(visual.ctl,[['classic','默认界面'],['nasa','航天档案']],function(v){return PREF.uiStyle===v;},function(v){PREF.uiStyle=v;save(LSKEY.pref,PREF);applyPref();refreshView();});
  var color=rowOf(s1,'深浅色','跟随当前界面风格调整配色。');segCtl(color.ctl,[['light','浅色'],['dark','深色']],function(v){return PREF.theme===v;},function(v){PREF.theme=v;save(LSKEY.pref,PREF);applyPref();});
  var font=rowOf(s1,'阅读字号','拖动滑杆预览，13—22 px。'),slider=el('input'),size=el('output');slider.type='range';slider.min='13';slider.max='22';slider.step='1';slider.value=String(PREF.fontSize);slider.setAttribute('aria-label','阅读字号');size.textContent=PREF.fontSize+' px';
  var preview=el('div','settings-reading-preview','代码航站 · 字号预览');preview.appendChild(el('code',null,'int main(void) { return 0; }'));
  slider.oninput=function(){PREF.fontSize=Number(slider.value);save(LSKEY.pref,PREF);applyPref();size.textContent=PREF.fontSize+' px';};font.ctl.appendChild(slider);font.ctl.appendChild(size);font.row.appendChild(preview);
  var motion=rowOf(s1,'装饰动效','控制模块渐入和轨道动画；系统启用“减少动态效果”时自动减少动画。');settingsToggle(motion.ctl,'装饰动效',function(){return PREF.motion!==false;},function(v){PREF.motion=v;save(LSKEY.pref,PREF);applyPref();});
  var s2=secOf(M.panels[1],'答题习惯'),auto=rowOf(s2,'答对后自动跳题','普通练习整题答对后自动跳到下一题，考试中关闭。展开解析或继续输入会取消这次跳转。');
  auto.row.classList.add('auto-next-setting');
  var toggle=settingsToggle(auto.ctl,'答对后自动跳题',function(){return SET.autoNext===1;},function(v){SET.autoNext=v?1:0;saveSet();syncDelay();});
  var delay=rowOf(s2,'自动跳题等待秒数','默认 3 秒，关闭自动跳题后仍保留此数值。');delay.row.classList.add('auto-next-delay');var wait=settingsNumber(delay,function(){return SET.autoNextSec;},function(v){SET.autoNextSec=v;saveSet();},1,60,1,'秒');
  function syncDelay(){wait.disabled=!toggle.checked;delay.row.classList.toggle('setting-inactive',!toggle.checked);}syncDelay();
  var flash=rowOf(s2,'答对后闪烁几秒','仅控制单选正确选项的高亮反馈，与自动跳题的等待时间分开；0 表示不闪烁。');settingsNumber(flash,function(){return SET.flashSec;},function(v){SET.flashSec=v;saveSet();},0,60,1,'秒');
  var s3=secOf(M.panels[2],'复习计划');
  var correct=rowOf(s3,'连续答对几次移出复习池','默认 2 次；达到次数后标为已掌握，再次答错仍会返回复习池。');settingsNumber(correct,function(){return SET.needCorrect;},function(v){SET.needCorrect=v;saveSet();},1,5,1,'次');
  var daily=rowOf(s3,'今日复习每次最多题数','默认 20 题；按 5 题调整，也可在复习页选择本次做更多。');settingsNumber(daily,function(){return SET.dailyMax;},function(v){SET.dailyMax=v;saveSet();},5,500,5,'题');
  var schedule=el('div','settings-info');schedule.appendChild(el('h4',null,'复习节奏'));schedule.appendChild(el('p',null,'答错当天进入复习；再次答对后，间隔依次为 1 → 3 → 7 → 14 → 30 → 60 天。间隔固定，毕业所需次数可在上方调整。'));s3.appendChild(schedule);
  dataSection(M.panels[3]);
  var s5=secOf(M.panels[4],'帮助与关于');s5.appendChild(el('p',null,'代码航站支持离线编程练习，并保存学习记录。题目和分值以当前题包为准。'));
  appendProjectNotice(s5);
  s5.appendChild(btn('打开使用说明',function(){M.m.remove();openHelp();},true));
  s5.appendChild(btn('查看第三方组件与许可',function(){M.select('licenses');}));
  var defaults=rowOf(s5,'恢复默认设置','恢复界面、答题及复习参数，保留题库、学习进度和历史成绩。');defaults.ctl.appendChild(btn('恢复默认设置',function(){if(!confirm('恢复界面、答题与复习参数为默认值？学习进度和题库保留。'))return;resetSettings();M.m.remove();openSettings('help');}));
  s5.appendChild(el('p','note','设置保存在当前浏览器。使用说明可随时从顶部“?”打开。'));
  renderThirdPartyLicenses(M.panels[5]);
  var foot=el('div','category-foot');foot.appendChild(el('span',null,'即时生效 · 自动保存在本机'));foot.appendChild(btn('完成',function(){M.m.requestClose();},true));M.box.appendChild(foot);
  if(typeof initial==='string')M.select(initial);
}
function renderThirdPartyLicenses(panel){
  panel.classList.add('third-party-notices');panel.appendChild(el('h3',null,'第三方组件与许可证'));
  var node=document.getElementById('third-party-data'),data;
  try{data=JSON.parse(node.textContent);}catch(e){panel.appendChild(el('p',null,'许可资料无法读取，请查阅完整分发包中的第三方组件说明和 licenses 文件夹。'));return;}
  appendProjectNotice(panel,data.project);
  panel.appendChild(el('p',null,data.scope));
  if(APP_PROFILE==='development'&&data.status)panel.appendChild(el('p','license-status',data.status));
  if(data.source_archive){var archive=data.source_archive;
    panel.appendChild(btn('保存运行组件对应源码包',function(){
      var raw=atob(archive.base64),bytes=new Uint8Array(raw.length);for(var i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
      var url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'})),a=el('a');a.href=url;a.download=archive.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},10000);
    }));panel.appendChild(el('p','note','源码包已随本 HTML 内嵌，无需联网；包含构建、修改与替换说明。'));
  }
  data.components.forEach(function(item){
    var card=el('article','license-component');card.appendChild(el('h4',null,item.name));
    card.appendChild(el('p','license-label',item.license));card.appendChild(el('p',null,item.purpose));
    if(APP_PROFILE==='public'){
      card.appendChild(el('p','license-origin',item.source));
    }else{
      var details=el('details'),summary=el('summary',null,'来源与核实进度');summary.tabIndex=0;details.appendChild(summary);
      details.appendChild(el('p',null,item.source));details.appendChild(el('p',null,'版本：'+item.version));details.appendChild(el('p',null,'核对说明：'+item.pending));
      item.artifacts.forEach(function(file){details.appendChild(el('code','license-fingerprint',file.path+'\nSHA-256 '+file.sha256));});card.appendChild(details);
    }
    panel.appendChild(card);
  });
  panel.appendChild(el('h4',null,'随附许可证原文'));
  panel.appendChild(el('p','note','以下原文已保存在当前 HTML 中，无需联网即可展开阅读；中文说明不替代原始许可条款。'));
  Object.keys(data.license_texts).forEach(function(path){
    var details=el('details','license-document'),summary=el('summary',null,path.split('/').pop());summary.tabIndex=0;details.appendChild(summary);
    var pre=el('pre',null,data.license_texts[path].text);pre.tabIndex=0;pre.setAttribute('aria-label',summary.textContent+' 原文');details.appendChild(pre);panel.appendChild(details);
  });
}
function appendProjectNotice(panel,project){
  if(!project){try{project=JSON.parse(document.getElementById('third-party-data').textContent).project;}catch(e){return;}}
  if(!project)return;
  var box=el('section','settings-info project-notice');box.appendChild(el('h4',null,'项目署名、许可与版权反馈'));
  var author=el('p',null,'项目发起与维护：'),link=el('a',null,project.maintainer+' · GitHub 主页');link.href=project.maintainer_url;link.target='_blank';link.rel='noopener noreferrer';link.tabIndex=0;author.appendChild(link);box.appendChild(author);
  box.appendChild(el('p','project-license',project.license));box.appendChild(el('p',null,project.development));box.appendChild(el('p',null,project.scope));
  var details=el('details'),summary=el('summary',null,'版权问题反馈与先行下架');summary.tabIndex=0;details.appendChild(summary);details.appendChild(el('p',null,project.copyright_response));details.appendChild(el('p',null,project.feedback));
  var feedback=el('a',null,'项目版权反馈入口（Issues）');feedback.href=project.feedback_url;feedback.target='_blank';feedback.rel='noopener noreferrer';feedback.tabIndex=0;details.appendChild(feedback);box.appendChild(details);panel.appendChild(box);
}
function helpList(panel,items){var list=el('ul','guide-list');items.forEach(function(t){list.appendChild(el('li',null,t));});panel.appendChild(list);}
function helpBlock(panel,title,text){panel.appendChild(el('h4',null,title));panel.appendChild(el('p',null,text));}
function openHelp(initial){
  var M=categoryDialog('使用说明','v0.4.1 · 从题库导入、C / Python 作答到文件题与备份。','guide',[['start','快速开始'],['questions','题型与提交'],['exam','模拟考试'],['review','复习与统计'],['data','题库与备份'],['keys','操作与快捷键'],['python','Python 与离线库'],['files','文件题与路径'],['issues','常见问题']]);
  var p=M.panels[0];p.appendChild(el('h3',null,'欢迎来到代码航站'));
  p.appendChild(el('p','guide-lead','导入题包后，就可以在浏览器中离线练习。'));
  var steps=el('ol','guide-steps');[['导入题库','在“题库管理”中选择本地 JSON。检查通过后，点“审阅题目”核对或修改内容。导入后仍可打开审阅。'],['选择练习','选择试卷后，可进行整卷练习、题型专练或模拟考试。题型、题量和满分以当前试卷显示为准。'],['作答与回顾','题型专练提交后就能看到结果；整卷练习按所选方式批改。选择交卷后批改或模拟考试时，交卷后再看成绩与解析。'],['保存自己的记录','浏览器会自动保存当前进度。换设备、清理浏览器或升级前，请分别备份题库、学习记录和需要保留的代码草稿。']].forEach(function(x){var li=el('li');li.appendChild(el('strong',null,x[0]));li.appendChild(el('p',null,x[1]));steps.appendChild(li);});p.appendChild(steps);
  helpBlock(p,'先用示例熟悉操作','解压整个发行包，用较新的桌面 Edge 或 Chrome 打开“代码航站.html”。“示例题包/示例题库.json”含 5 卷 27 题；“Python示例题库.json”含 3 卷 13 题，A 卷基础与文件 40 分、B 卷填空改错 30 分、C 卷离线库 60 分。说明与参考答案在同目录，需自行导入，页面不预装题目。');
  helpBlock(p,'使用前请留意','题库、学习记录和代码草稿需分别备份；普通练习与考试的反馈时机不同。题目语言由题包指定，无需自行安装 C 编译器或 Python。文件题使用题包内的虚拟素材。');
  p.appendChild(btn('了解 Python 与离线库',function(){M.select('python');}));p.appendChild(btn('文件题的路径怎么用',function(){M.select('files');}));
  p=M.panels[1];p.appendChild(el('h3',null,'按题型完成作答'));
  [['单选题','普通练习点击一个选项即记录本题答案并给出反馈，首次作答计入成绩。答过的题可用“撤销本题作答重做”重新练习。'],['多选题','可以反复勾选或取消，再点击“提交”。全部选对且无错选才得分；少选、多选或错选不得分。选项数量由题目决定，支持 A—H。'],['普通填空','按顺序填写各空，再点击“提交”。是否区分大小写、空格，以及允许的数值误差，都由题包规定；按题面填写，各空分别计分。'],['程序填空','只填写代码空位，保留结构，使用英文半角符号。C 按题包候选答案逐空核对；Python 运行组装后的程序，按题包的整题或部分分规则评分。Python 每空限单行代码，注意大小写与缩进。'],['程序改错','只修改题面允许的错误位置。C 按逐处核对规则评分，编译运行用于辅助检查；Python 按程序测试及修改要求判分。Python 不增删行，保留其他行的缩进；要求 #**** 时在修改行末添加标记，只加标记不算改正。自测不记分，“提交”才记录结果。'],['编程题','C、Python 都可以进行整卷练习和题型专练。运行用于检查代码；“提交”按题包公开用例判分，全部通过获得整题分数。文件题还须生成符合要求的输出文件。测试只检查题包列出的输入；环境故障不记作答错。'],['连续小问','同一材料可拆成多个独立小问，沿题序连续显示。题干可能重复，答题卡显示类似 7(1)、7(2)；各小问分别提交、计分和复习。']].forEach(function(x){helpBlock(p,x[0],x[1]);});
  helpBlock(p,'先自测，再提交','把需要的标准输入一次填入“运行输入”区，运行中无法继续键入。自测展示本次实际输出，不等于通过全部用例。不要额外打印题目未要求的提示文字；输出正确但异常退出也可能不能通过。可停止运行、修正后再试，代码可从题目页另行导出保存。');
  helpBlock(p,'答案、解析与自动跳题','普通练习查看答案会按页面确认提示记为错答并加入复习。答对后自动跳题默认关闭，可在“设置 → 答题习惯”开启并选择等待秒数；只对整题答对生效，展开解析可取消当次跳转。');
  p=M.panels[2];p.appendChild(el('h3',null,'考试期间先作答，交卷后看成绩'));
  helpBlock(p,'整卷练习的批改方式','首页的整卷练习可选择“即时批改”或“交卷后批改”。即时批改逐题反馈；交卷后批改允许修改答案、隐藏答案解析，仅保留答题、交卷和放弃入口，不倒计时。整卷包含编程题。选择交卷后批改时，自测只展示输出，交卷后统一判分。成绩可在统计中回顾。题型专练仍即时反馈。');
  helpList(p,['首页选择“模拟考试”，设置 1—180 分钟（默认 60 分钟），选择试卷后开始。考试按试卷所含题型组卷，编程题在交卷后运行用例。','考试中选项和输入会保存，可修改或清除；不提前显示对错和解析。标记为“待检查”方便交卷前回看。','答题卡：蓝色表示已作答，浅黄表示部分填写，★ 表示待检查。当前题另有边框标识；这些颜色不代表答对或答错。','倒计时按截止时间计算，打开设置、切到后台或关闭页面也继续。关闭期间到时，再次打开时自动收卷。','考试界面只保留答题操作；点击交卷或放弃考试结束。放弃不生成成绩，也不计入复习和统计。',
    '可手动交卷，也会在到时后收卷；未答计零分，交卷后该场答卷只读。C 改错按逐处核对规则计分；Python 填空、改错及编程题按其运行规则批改。','在“统计 → 考试成绩”选择场次，默认最近一次。进入详情可回看各题、答案和用时，不覆盖正在进行的普通练习。']);
  helpBlock(p,'准备环境与恢复批改','含 Python 的试卷先准备运行环境和本卷库，完成后才创建答卷并开始考试计时；准备时可取消。交卷后若批改被中断或出现环境故障，原答案和截止时间会保留，回到锁定答卷后按提示重试，也可刷新后重开。同一答卷只归档一次，不会重新获得作答时间。');
  helpBlock(p,'需要复核时','若参考程序或部分分结果存在冲突，先导出待复核答卷并保留题包，交给题包维护者检查。当前不支持人工复核后直接录分；选择放弃前先保存材料，放弃不生成本场成绩。');
  helpBlock(p,'两种时间','考试剩余时间持续倒数；“本题用时”是当前题的活动阅读时间，切题、离开练习、打开弹窗或进入后台会暂停。两者用途不同。');
  p=M.panels[3];p.appendChild(el('h3',null,'复习与学习统计'));
  helpList(p,['答错或查看答案的题当天进入复习池；再次答对后，间隔按 1 → 3 → 7 → 14 → 30 → 60 天逐步延长。','当前连续答对 '+SET.needCorrect+' 次后移出复习池、标为已掌握；以后答错会返回。次数可在“设置 → 复习计划”调整，固定间隔不可修改。','复习页可切换今日到期、全部未掌握、已掌握或我的标记，再按试卷选择本次复习；再次点击已选卡片可取消选择。','手动“标记待复习”便于收藏回看，不等同于题目已掌握。考试里的“待检查”仅用于该场考试。','统计记录累计作答、活跃天数、复习状态和近 7 天作答量；累计作答按提交次数计，同一题重做后再次提交会再次累计。']);
  helpBlock(p,'练习答题卡','绿色表示整题答对，红色表示答错，黄色表示部分正确；当前题有边框，★ 表示手动标记，小圆点表示已掌握。点击编号可直接跳题。考试采用单独的已作答配色。');
  p=M.panels[4];p.appendChild(el('h3',null,'题库独立管理，记录分别备份'));
  helpBlock(p,'导入与更新','从首页“导入 / 管理题包”或“设置 → 题库与数据 → 管理题库”进入。支持选择本地 JSON 或粘贴 JSON；先校验和预览，再确认保存。Word、PDF 和 ZIP 需先转换或解压成受支持的题包 JSON，不能直接当题库导入。校验在本机完成，文件不会上传。');
  helpBlock(p,'启停、删除与修订','停用隐藏题库并保留关联记录；删除前会说明影响。更新需使用相同题包标识及更高修订号；若题干、答案、题序或判分规则发生变化且已有记录，须按页面提示确认清除关联数据。考试进行中不允许修改题库。');
  var backups=el('div','guide-backups');[['题库备份','在题库管理中导出，包含已导入题包、插图和启停状态。'],['学习记录','导出练习进度、复习档案、标记、统计、历史考试及答题/复习参数；不包含题包或显示偏好。'],['代码草稿','需要保留的改错代码在题目页导出；编程草稿使用编程页的导出功能另存。']].forEach(function(x){var card=el('div');card.appendChild(el('strong',null,x[0]));card.appendChild(el('p',null,x[1]));backups.appendChild(card);});p.appendChild(backups);
  helpBlock(p,'恢复顺序','先恢复题库，再导入学习记录，最后恢复需要的代码草稿。旧版学习记录仍支持导入，但必须先备齐记录所引用的题库。迁移前建议保留原始 JSON 和导出的备份文件。');
  helpBlock(p,'存储、升级与清空','数据仅存在当前浏览器。新版升级保留题库、学习记录、考试、草稿和设置；遇到无法安全读取的数据版本会进入恢复页，保留原数据并支持导出故障备份。换浏览器、无痕模式、清理浏览器数据或移动本地HTML文件后，浏览器可能使用不同的存储位置；升级前建议导出备份，并在原位置替换HTML。设置中的清空操作需你确认。');
  helpBlock(p,'更名入口与网站地址','正式入口为“代码航站.html”。从旧名称入口改到新名称时，先在旧入口导出题库、学习记录和代码草稿，再在新入口恢复。复制 HTML 不包含浏览器内的数据；本地网站更新继续使用原网址。发现空题库时先检查浏览器、文件位置和网址。');
  p=M.panels[5];p.appendChild(el('h3',null,'鼠标、键盘都可以操作'));
  var keys=el('dl','guide-keys');[['1—8 / A—H','按本题实际选项选择；多选为切换勾选。普通单选即时记录，考试可修改。'],['Enter / → / ←','下一题 / 下一题 / 上一题。'],['N','随机跳到本组另一题。'],['S','练习时切换待复习标记；考试时切换待检查标记。'],['R','仅选择题普通练习可查看答案，需确认并计为错答；考试禁用。'],['Esc','关闭弹窗。'],['Tab / 方向键','Tab 移动焦点；设置和说明的分类标签支持方向键、Home、End 切换。']].forEach(function(x){keys.appendChild(el('dt',null,x[0]));keys.appendChild(el('dd',null,x[1]));});p.appendChild(keys);
  helpBlock(p,'输入框内优先打字','光标在输入框、编辑器、按钮或其他可编辑控件中时，不触发全局切题快捷键。多选和填空仍需点击“提交”。图片可以点击放大；顶部“?”可随时重新打开本说明。');
  p.appendChild(btn('第三方组件与许可证',function(){M.m.remove();openSettings('licenses');}));
  p=M.panels[6];p.appendChild(el('h3',null,'Python：先准备环境，再开始作答'));
  helpBlock(p,'语言与代码','语言由题包指定，不能直接把 C 题切换成 Python。Python 使用 Pyodide 0.29.3 / CPython 3.13.2，无需安装本机解释器。工作区支持 Tab / Shift+Tab 缩进、UTF-8 .py 导入导出及草稿保存。');
  helpBlock(p,'可用离线库','题包可声明 sqlite3（数据库）、lzma（压缩）、tzdata（时区）、jieba（0.42.1 默认词典）、jieba-small（同版小词典）和 numpy（2.2.5 数值计算）。库已内嵌，无需联网；默认和小词典不能在同题混用，结果以指定词典为准。给旧题增加 import 不会自动启用可选库，缺库需核对题包声明。');
  helpBlock(p,'整题与部分分','Python 程序填空、改错可按题包选择整题或逐空/逐处评分。写法与参考答案不同，只要完整程序正确且符合修改要求，也能得分；部分分会将其他空或错处补成参考答案，再分别测试你的填写。未填写、漏改或缺少标记可能影响对应部分；修改不允许的行或增删行可能使整题不得分。参考程序有误或判分结果冲突时，会提示复核，不记作答错。');
  helpBlock(p,'运行范围与限额','单源文件，完整输入在运行前提供。源码最多 64 KiB，单点输入 16 KiB，两路输出合计 64 KiB；每点学生程序执行预算 2 秒，环境初始化与库准备另计。每点独立环境，不能依赖上一点的变量、模块修改或文件。不支持任意 pip 安装、桌面窗口、真实系统进程或线程。详细范围见发行包 PYTHON.md。');
  helpBlock(p,'练习顺序','建议先做 Python 示例 A 卷的基础与文件，再做 B 卷的部分分和改错，最后做 C 卷的六道离线库题。先运行检查，再提交；参考答案在同包外部文件中，可在尝试后对照。');
  p.appendChild(btn('查看文件题与路径',function(){M.select('files');}));
  p=M.panels[7];p.appendChild(el('h3',null,'文件题：按题面读素材、写结果'));
  helpBlock(p,'素材在哪里','素材随题包加载到当前测试点的虚拟文件系统，无需手工放进电脑 C 盘。相对路径、文件名、大小写及编码按题面填写。每个测试点和每次运行重新加载素材，不能依赖上次生成的文件；虚拟结果不会自动保存到真实电脑目录。');
  helpBlock(p,'自测使用哪份素材','“运行输入”可自定义标准输入；带文件的题使用首个文件测试点所附素材进行自测，不会替你遍历全部文件测试点。普通练习点“提交”，或整卷交卷后，才按题包全部测试点检查。');
  helpBlock(p,'Python 的 C:/素材 与 C:/KS','仅在题包显式开启路径映射时，这两个地址才指向本次运行的虚拟素材目录和结果目录，不是真实 C 盘，也不是完整 Windows 模拟。该映射不能直接套用到 C 题。优先使用题面中的 /，避免反斜杠字符串转义。');
  helpBlock(p,'示例 A 卷第 4 题','读取 C:/素材/message.txt 的 UTF-8 文本，生成 C:/KS/answer.txt 并输出原文本长度：');
  p.appendChild(el('pre','guide-example','from pathlib import Path\n\ntext = Path("C:/素材/message.txt").read_text(encoding="utf-8")\nPath("C:/KS/answer.txt").write_text(text.upper(), encoding="utf-8")\nprint(len(text))'));
  helpBlock(p,'哪些结果需要满足','题包可要求控制台输出、文件，或两者同时正确。只打印文字不能替代生成文件。普通文件按原始字节比较，编码、换行和空格都可能影响结果；用 with 或及时关闭文件。SQLite 内容判分独立检查表、列和数据，插入顺序与物理布局可不同，仍须实际生成数据库。');
  helpBlock(p,'文件报错怎么查','找不到文件：核对名字、大小写、目录和映射开关；乱码：确认 UTF-8 或 GBK；输出正确仍失败：检查结果文件、完整内容、编码及是否同时要求控制台输出。素材缺失或路径配置错误需题包维护者修正，保留题号和完整报错。');
  helpBlock(p,'文件容量','Python 每点输入素材合计最多 1 MiB，输出文件合计采集最多 64 KiB；题包整体最多 2 MiB。C 文件题使用其既有文件规则和限额，不能套用 Python 的目录与容量。文件详情只展示大文件前 64 KiB，运行和判分仍使用完整内容。');
  p=M.panels[8];p.appendChild(el('h3',null,'遇到问题，先保留答案与记录'));
  [['没有题目或旧记录','首次打开需导入 JSON；已有记录时，先确认原浏览器、原网址或文件位置，以及是否进入无痕模式。不要先清理浏览器数据。'],['导入检查不通过','按错误提示检查题包版本、题型、答案、测试点和容量。Word、PDF 先转换，ZIP 先解压；改扩展名不会完成转换。'],['Python 正在准备或提示缺库','等待本卷环境与库准备完成，准备阶段可取消。缺库先核对题包的库声明，当前不支持任意安装 pip 包。'],['程序超时或输出正确仍失败','停止后检查死循环、额外输入、过量输出及异常退出；再检查全部测试点、文件和修改规则，一个自测通过不等于整题通过。'],['批改失败或需要复核','环境故障按提示重试；参考程序或结果冲突先导出待复核答卷并保留题包，再联系题包维护者。不要清空数据来处理。'],['存储或升级异常','先导出题库、学习记录及代码；恢复页先保存故障备份。迁移时按题库、学习记录、草稿的顺序恢复，再核对成绩。'],['反馈问题','记录 v0.4.1、浏览器、操作步骤、题号和完整报错；可从设置的帮助与关于进入项目反馈。不要把私人题库或学习记录直接作为公开附件上传。']].forEach(function(x){helpBlock(p,x[0],x[1]);});
  p.appendChild(btn('查看备份与迁移',function(){M.select('data');}));
  var foot=el('div','category-foot');foot.appendChild(el('span',null,'随时从顶部“?”重新查阅'));foot.appendChild(btn('开始使用',function(){M.m.requestClose();},true));M.box.appendChild(foot);if(typeof initial==='string')M.select(initial);
}
