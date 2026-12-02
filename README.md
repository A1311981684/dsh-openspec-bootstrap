# dsh-openspec-bootstrap

<img src="docs/market/logo.png" width="88" alt="dsh-openspec-bootstrap">

DSH Web 插件：在 DSH 工作区一键初始化 OpenSpec 2.x，让规格驱动开发开箱即用。English: A DSH plugin that bootstraps OpenSpec 2.x in DSH workspaces.

<!-- 市场徽章位置：上架后在此补充。 -->

## 功能

- 新建工作区后弹窗询问是否初始化，也可勾选“以后都自动”。
- 会话输入框工具行显示 OpenSpec 按钮，按当前状态提供初始化或撤销入口。
- 已初始化时显示状态，可查看目标目录、技能与配置情况。
- 支持撤销初始化：干净空骨架可撤销，存在用户规格或变更内容时拒绝。
- 未安装 OpenSpec 时给出提示、安装命令和重新检测入口。
- 自动模式开关：随时切换回每次询问。

## 界面

![新建工作区后询问是否初始化](docs/market/01-new-workspace.png)
![会话工具行按钮与目标目录提示](docs/market/02-session-button.png)
![初始化前的确认与沙箱模式](docs/market/05-confirm-init.png)
![撤销初始化确认](docs/market/03-undo-dialog.png)
![未安装 OpenSpec 时的安装指引](docs/market/04-not-installed.png)

## 安装

任选一种方式：

1. 在 DSH 插件市场搜索 `dsh-openspec-bootstrap` 安装。
2. 通过 DSH 主代理的 `plugin_manager` 安装本地目录。
3. 用 npm 安装 `dsh-openspec-bootstrap`，然后在 DSH 插件页启用。

插件依赖本机可用的 OpenSpec 2.x。官方安装命令：

```sh
curl -fsSL https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/scripts/binary/install.sh | sh
npm install -g @fission-ai/openspec@latest
```

安装后可用 `openspec --version` 确认版本。

## 使用

**新建工作区**：弹窗询问是否立即初始化；选择“初始化并以后都自动”后，后续新工作区会静默完成初始化，失败时仍会提示。

**已有工作区**：在会话输入框工具行点击“初始化 OpenSpec”，插件会解析工作区最近的项目根并创建 OpenSpec 骨架。

**已初始化工作区**：按钮显示当前初始化状态；满足干净空骨架条件时可直接撤销，有用户内容时只展示状态与拒绝原因。

**未安装 OpenSpec**：按钮显示未安装提示，弹窗提供官方安装命令、查找位置和“重新检测”。

## 兼容性

- 已在 DSH `0.2.2-rc.5` 实测。
- `engines.dsh`: `>=0.2.0 <0.3.0`。
- 需要本机 OpenSpec 2.x。

## 安全说明

- **沙箱继承**：初始化和撤销都通过 `ctx.shell` 在沙箱执行器里运行，会话内触发时继承该会话当前的沙箱模式（只读 / 工作区内修改 / 完全访问）；目标目录不在会话可写根下时，执行期间临时授权、用完立即释放。新建工作区弹窗没有会话，使用部署默认模式，边界设为该工作区目录。
- **审批策略分支**：DSH 的审批接口要求会话有 open turn，浏览器按钮触发时通常不满足，因此插件按会话审批策略执行——`ask` 时先弹插件内确认框，确认后才发起；`never` 时允许一键执行。接口层同样校验，`ask` 且未确认直接拒绝，不执行任何命令。
- **宿主认证**：状态、初始化、撤销三条接口都先调用 `ctx.connection.requestRejection`，拿不到认证能力或抛错时直接拒绝。
- **路径限制**：接口只接收 `workspaceId`，真实目录由宿主 `workspaceRegistry` 反查；撤销删除前对每个路径做 realpath 包含性校验，只删本插件写入的文件，目录里有用户内容时拒绝撤销。
- **fail closed**：宿主没有沙箱策略或 shell 执行器时直接报错，不回退到不受约束的执行方式。

## 开发

```sh
npm test
# node --test test/*.test.js，共 24 个测试文件（30 个用例），不需要安装依赖
```

代码结构：`index.js` 是 Host 路由与认证，`client.js` 是 Web UI，`lib/openspec.js` 负责 OpenSpec 检测、初始化与撤销。

更多实现细节见 [docs/DETAIL.md](docs/DETAIL.md)。

## 许可证

[MIT](LICENSE)
