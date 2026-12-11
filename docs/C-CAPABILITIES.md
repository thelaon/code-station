# C运行能力与边界（v0.4.1交接说明）

这份说明对应2026-12-11验收的Clang候选。发布成品仍须主线重新联合验收。

1. **浮点环境**：long double计算及匹配的输入输出已接入，但这不等于完整fenv。当前没有完整的算术异常状态观测或任意动态舍入环境；依赖fetestexcept检测每一次除零、溢出，或fesetround改变后续所有运算的程序，不在保证范围。Wasm原生浮点不暴露异常状态；完整支持需配套软件运算及编译/库路径，不能只定义几个FE宏。[Wasm规范](https://www.w3.org/TR/2026/CRD-wasm-core-2-20261009/#floating-point-operations)
2. **命令和进程**：system(NULL)返回0，表示没有命令处理器；非NULL请求失败并设置ENOSYS。不能用system调用电脑上的shell、编译器、Python或任意命令。也没有完整fork/exec/子进程环境。页面中的C和Python运行器是分别管理的能力，不等于C程序可启动Python进程。
3. **locale地区数据**：setlocale支持C、POSIX、C.UTF-8及C.utf8别名，支持分类查询恢复和环境变量校验。没有完整的各国语言/货币/日期/排序数据；接受UTF-8不等于中文/德文/法文地区规则齐全。当前严格名称策略会拒绝其他名称；newlocale/uselocale和C++地区功能未作完整保证。
4. **异步系统信号和线程**：显式signal/raise及abort的SIGABRT处理器投递已验收；没有完整OS异步信号、进程间kill、信号掩码/等待及多线程信号分发。Worker终止是页面管理操作，不等同于向C进程发送可捕获的系统信号。
5. **文件与权限**：内存文件、临时文件、追加标志、常规内存文件freopen(NULL)已接入；不是自由访问用户硬盘的真实OS文件系统。NULL名称重开仅为列明内存文件策略，没有完整POSIX描述符权限重建；输入输出通过页面/题目文件接口交换。FILE私有ABI适配与固定SDK33绑定，升级库或线程配置必须复核。
6. **语言、库和二进制互通**：当前验收以C99和旧题GNU99为主，不宣称完整C11/C17/C23、完整C++工程或任意原生动态库支持。C99 gets可链接但保留过时提示，C11/C17声明隐藏；strnlen按上游要求启用POSIX/GNU等特性宏。WASI编译物不能据扩展名相同就作为Pyodide的Emscripten扩展加载，后续C/Python库互通须匹配目标ABI。[Pyodide ABI](https://pyodide.org/en/stable/development/abi.html)
7. **运行预算**：现有保护含输出合计64KiB、2MiB栈、应用线性内存最高256MiB；单文件32MiB、宿主文件数据缓冲128MiB、同时打开32个资源、256个命名项及1024字节路径。128MiB不是整个浏览器RSS上限。超预算是产品执行限制，不代表C语法不支持。

原清单保留C99 7项、旧题6项比较差异：perror错误文字2、FE_ALL_EXCEPT非零假设1、abort/assert退出形态3，C99另有缺扩展声明宏的strnlen1。它们不能全算函数缺失；对应可移植契约已单独核对。不能据此宣称完整ISO C/POSIX符合性。

历史一次Edge启动超时未唯一归因；随后各浏览器10次独立上下文启动成功，但不能保证所有设备20秒内初始化。失败清理、取消和后续恢复已有专项验证。
