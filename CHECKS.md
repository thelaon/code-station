# 发布检查

本版目标v0.4.1。Python完整回归为25组，另需在最终同一成品运行Clang能力、原题、恢复及混合考试检查。历史检查不能代替本轮结果；详细结果保存在私人发行记录。

## v0.2.1 限时编程并入测试

公开配置成品检查 113 项、构建 10 组通过。离线 Edge 验证了新限时卷纳入编程题、手动交卷、到期锁定、批改失败后刷新重试、逐题得分与失败明细、只读代码和备份恢复。真实一分钟考试关页至到期，重开后按原答卷得到 22/22，只生成一条历史记录。使用公开 v0.2.0 页面实际升级，已存在的限时答卷保留原题单、作答、截止时间和历史。

整卷练习两种批改方式、正式题包导入、放弃后刷新、普通编程与改错均复测。随附示例的 27 道题全部复验，含编程题的示例限时卷三题得 6/6。8 项运行资源与 v0.2.0 的成品指纹一致。

## v0.2.0 检查记录

已完成：公众成品112项、构建保护9组、公开页面综合7组/206项布局、六题型和整卷批改8组/12布局、存储异常7组、升级保数据6组、许可12布局、UI12布局及折叠预览4配置。包含真实WASM编译运行、考试交卷与放弃、记录备份和刷新恢复。示例题库27题已逐题验证，整数求和及GBK中文用例实际运行通过。

已在Windows桌面Edge检查，320/390宽度为桌面模拟。测试结果不等于所有浏览器、C程序和输入均已验证。来源与许可边界见第三方组件说明和LICENSE-SCOPE.md。

## 复验

构建只需要Python标准库。成品语法检查需要Node；浏览器脚本需要Playwright及Edge，允许用CQUIZ_PLAYWRIGHT指定模块路径、CQUIZ_BROWSER指定浏览器。

```text
python build.py --profile public --output 代码航站.html
python scripts/check.py --html 代码航站.html --node node
python scripts/test_build.py
node scripts/test_ui.cjs 代码航站.html
node scripts/test_licenses.cjs 代码航站.html
node scripts/test_public_release.cjs 代码航站.html
node scripts/test_demo_bank.cjs 代码航站.html
node scripts/regression.cjs 代码航站.html
```

scripts/test_full_feedback.cjs、test_pack_preview.cjs和test_upgrade.cjs可通过CQUIZ_APP指定当前待检HTML。升级脚本允许额外指定旧HTML；没有旧文件时使用旧行为夹具，不把夹具冒称为真实旧版。

scripts/audit_release.py --history只读检查公开清单、递归源码包和Git对象。scripts/prepare_release.py按清单导出并核对发行源码与单独发行页面一致，不包含Git目录、私人取证或第三方真题。脚本不会自动上传或公开发布。

## C 符号合并回归（2026-11-22）

`node scripts/test_c_symbols.cjs chrome` 或 `msedge` 验证真实页面上的 12 组块作用域声明、浮点类型和函数指针组合。可用 CQUIZ_REPORT_DIR 保存结果。更大的原题与专项证据保存在私人开发日志。

## Python 基础文件题（2026-11-23）

`node scripts/test_python_files.cjs msedge` 或 `chrome` 验证素材读取、UTF-8/GBK、二进制、文件缓冲收尾、缺失/错误/超限文件、目录与链接、逐点隔离和恢复，以及真实导入、自测、练习、考试、刷新和归档。可用 CQUIZ_REPORT_DIR 保存结果。文件题沿用版本 1 的文件名、字节判分和限额；中文目录、同名输入输出与 Windows 路径留待后续。`test_python_full.cjs` 已纳入此组，整体为十四组。

`python scripts/test_python_files_native.py --python <CPython路径> --report <报告路径>` 使用同一组独立用例核对原生解释器。Windows 控制台 CRLF 按既有应用比较器归一化，文件字节保持精确；浏览器专用链接与虚拟目录用例另测。首次发现的平台换行差异记录在私人原始报告，不作为库缺陷。

Python 文件专项另覆盖中文相对文件名、512 KiB 素材、1 MiB 输入边界、合计超限、C 原有限额，以及大文件预览的二进制与 UTF-8 边界。`--validation-only` 可只复验请求校验及预览，不等同完整文件运行与界面验收。

完整脚本给 106 项双路径运行及恢复专项预留 10 分钟的整组等待，不改变学生程序每点 2 秒的预算。已有同成品证据时，可用 `CQUIZ_TESTS_FROM` 接续指定组；接续报告只证明 `selectedGroups` 中的项目，不能单独当作十四组全验收。

## Python 文件协议2（2026-11-26）

`node scripts/test_python_file_v2.cjs msedge` 或 `chrome` 覆盖目录/路径边界、同名读写、双重判分和候选标准输出、输入恢复、父目录及最终文件链接拒绝，以及真实导入、备份恢复、提交失败与修正、自测、考试和归档。沿用两个初始化路径。该组加入 `test_python_full.cjs` 后，完整回归为十五组。

`python scripts/test_python_files_native.py --python <CPython路径> --suite tests/python/file-v2-cases.cjs --report <报告路径>` 独立核对同一组可适用于本机的输入、输出和联合判分；虚拟根目录或链接专用项不移植到宿主根目录。默认不传 `--suite` 时仍核对版本1用例。

## Python 考试素材路径（2026-11-30）

`node scripts/test_python_windows_paths.cjs msedge` 或 `chrome` 验证版本3显式映射、正反斜杠、chdir 后盘符定位、低层文件描述符、复制与目录操作、编码及联合判分、未知路径与越界拒绝、逐点隔离、超时恢复、符号链接拒绝，以及真实题包导入、备份恢复、自测、练习、考试和归档。关闭页面网络，在快照与公开初始化两条路径运行。未开启标记的版本3仍按相对路径运行；C 与旧版本规则另由既有组检查。完整回归现为十六组。

原生逻辑对照：`python scripts/test_python_files_native.py --python <CPython路径> --suite tests/python/windows-path-cases.cjs --windows-roots-reference --report <报告路径>`。此模式只把独立用例源码中的 C 盘前缀换成临时目录，不访问真实 C:/素材、C:/KS；核对文件处理结果，不能替代浏览器映射测试。纯路径运算、大小写和虚拟环境专用项不作为 Windows 原生一致性断言。

## Python 填空与改错（2026-11-30）

`node scripts/test_python_exercises.cjs msedge` 或 `chrome` 验证版本4、规范化往返、等价写法、大小写/缩进/语法错误、重复空位、空答、多行注入、硬编码、指定修改行、标记、超时及恢复；两种初始化路径覆盖文件与控制台联合判分。真实界面另验自测停止、环境故障不计分、错误后撤销修正、草稿/记录/题库备份、考试不提前判分、批改故障锁定与重试、真实一分钟关页到期重开、单次归档及窄屏布局。完整回归现为十七组。

独立原生程序结果与原始考试资料适配对照保留在私人开发证据中；公开测试仅含自编问题。原生结果核对不能替代浏览器填写规则、计时及存储流程验证。

## Python 部分分（2026-12-01）

`node scripts/test_python_parts.cjs msedge` 或 `chrome` 验证 `grading:parts` 的两条初始化路径、等价程序、语法/空白/漏改/缺标记时保留其他部分分数、修改范围和行数的全题限制、文件联合判分、结论冲突与参考数据错误转复核、参考摘要缓存、运行规模及总预算。实际界面验证中途停止、环境故障原子性、撤销重做、部分成绩及题包规则标识的备份一致性、考试部分分和单次归档、待复核答卷导出与退出。`--ui-only` 只复验界面，不算双路径运行证据。完整回归现为十八组，先执行本组。

自编用例的原生 CPython 独立对照、三道私人真实样题的逐空适配及演示包对照留在私人开发证据。FNV 64 指纹还与 BigInt 独立计算及已知向量核对；它仅用于评分规则兼容性识别。


Python可选库与SQLite内容判分：`node scripts/test_python_libraries.cjs msedge`（另跑chrome），覆盖版本5声明、元数据/词典、逐点隔离、独立数据库检查、损坏资源、停止恢复、考试与记录绑定。完整矩阵已包含此组。

## v0.4.1 随包Python示例

`node scripts/test_python_demo.cjs msedge`（另跑chrome）实际导入发行示例的3卷13题，使用随包参考答案逐题作答，核对40/30/60分、部分分、SQLite内容而非打印文字判分、行顺序独立、模拟考试及刷新保数据。通过CQUIZ_REPORT_DIR保存报告和实际界面截图。该组已加入test_python_full.cjs，完整入口现为20组。独立示例包与用户包都包含JSON、说明、参考答案及许可。

第四批AST隔离副本：test_python_structure.cjs加入完整回归后共25组。版本8改错可显式检查语句布局；具体范围和实际证据见docs/PYTHON-AST.md及交付目录门禁。
