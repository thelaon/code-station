> 版本8 Python改错的显式AST规则见 [PYTHON-AST.md](docs/PYTHON-AST.md)，已随本版接入。

> 本目录为 v0.4.1 之后的未发布 Python 开发副本：支持版本6输出比较/条件及版本7显式人工复核。页面沿用 v0.4.1 版本标签，以构建编号和 SHA256 识别本候选。详见 [新增能力与复验](docs/PYTHON-NEXT.md)。

# 代码航站 · Code Station

离线运行的编程练习工具。支持导入题包、练习、模拟考试、复习、统计和本机 C、Python 程序运行，无需账号、服务器或模型 API。

## 下载与使用

当前本地集成版本为 **v0.4.1**，支持 C、Python 练习与考试。完整操作见 [使用说明](docs/发行版使用说明.md)，包括文件题路径、判分、考试恢复与备份迁移；Python 详细范围见 [Python 说明](docs/PYTHON.md)，本次本地集成变化见 [v0.4.1 说明](docs/RELEASE-NOTES-v0.4.1.md)。

1. 解压 v0.4.1 发行包。历史公开版本及后续更新见 [GitHub Releases](https://github.com/thelaon/code-station/releases)。
2. 双击“代码航站.html”。在「题库管理」中选择 JSON 题包，审阅后确认导入。
3. 可先导入随附“示例题包/示例题库.json”，或“示例题包/Python示例题库.json”体验；顶部“?”提供完整说明。

页面不预装题目。通用示例5卷27题，含六种题型、两张插图和连续小问；新增Python示例3卷13题，覆盖基础、文件、部分分、SQLite、压缩、时区、分词和NumPy。示例由本项目独立编写，不是考试真题；详见[通用示例](examples/demo-bank/README.md)与[Python示例](examples/demo-bank/Python示例说明.md)。Word、PDF和ZIP不能直接作为题包导入。

## 功能与数据

- 单选、多选、普通填空、程序填空、改错和编程；题库支持启停、更新、删除及备份。
- 整卷练习可选即时批改或交卷后批改。新开的模拟考试包含试卷中的编程题，手动交卷或到期后统一批改。
- 复习计划、统计、历史答卷、代码草稿和本机C程序自测。
- 默认/航天两套界面、字号和动效设置、可选答对自动跳题。

数据保存在当前浏览器。题库、学习记录、代码草稿需要分别备份；恢复时先恢复题库。升级保留数据，移动HTML、换浏览器或清理浏览器数据前请先备份。复制HTML不会带走浏览器记录。

[使用说明](docs/发行版使用说明.md) · [v0.4.1 更新说明](docs/RELEASE-NOTES-v0.4.1.md)

## 从源码构建

Python 3.9+，只使用标准库：

```text
python build.py
```

输出`dist/代码航站.html`及同名构建清单。发行源码默认使用`public`配置，根目录“代码航站.html”也是公众界面。需要完整诊断信息时，可显式指定`--profile development`；本地私人开发目录可使用不同默认配置，以build-manifest.json为准。

```text
python build.py --profile public --output 代码航站.html
python scripts/prepare_release.py
```

后者生成用户发行包、独立示例包及源码包，不推送仓库或改变仓库可见性。构建依赖顺序和版本号在build-manifest.json维护；修改src后重新构建，不要只改生成HTML。[开发说明](docs/DEVELOPMENT.md)介绍模块与维护入口。

## 检查

成品检查需要Node；浏览器检查另需可选Playwright和桌面浏览器，不属于应用运行依赖。

```text
python scripts/check.py --html 代码航站.html --node node
python scripts/test_build.py
node scripts/test_public_release.cjs 代码航站.html
node scripts/test_demo_bank.cjs 代码航站.html
```

运行环境、回归范围和其他检查见[CHECKS.md](CHECKS.md)。浏览器检查使用隔离的合成数据，不修改使用者记录。

Python 全量入口为 `node scripts/test_python_full.cjs msedge` 和 `node scripts/test_python_full.cjs chrome`。运行前将 `CQUIZ_PREVIOUS` 设置为真实旧版发行 HTML；可用 `CQUIZ_REPORT_DIR` 指定结果目录，`CQUIZ_PLAYWRIGHT` 指定 Playwright 模块。固定用例位于 `tests/python/runtime-cases.json`。

## 许可与版权反馈

项目由[thelaon](https://github.com/thelaon)发起和维护，主要通过生成式AI辅助开发，不宣称全部代码为手写或整个项目全部原创。

依法可授权的自有部分采用[MIT](LICENSE)，范围见[LICENSE-SCOPE.md](LICENSE-SCOPE.md)。第三方组件及派生修改保留各自许可，见[第三方组件说明](第三方组件说明.md)；对应源码可从Release下载，或从“设置 → 第三方许可”离线保存。其他导入题库不因使用本工具取得授权。

维护者知悉能定位具体内容的版权异议后，将立即启动相关内容的先行暂停分发或下架，再核查、移除或替换。这不构成免责或对MIT的附加限制。反馈方式和处理范围见[COPYRIGHT.md](COPYRIGHT.md)，其他问题可提交[Issue](https://github.com/thelaon/code-station/issues)。
