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

- 状态、初始化与撤销等本机接口均先调用 `ctx.connection.requestRejection` 做宿主认证；拿不到认证能力或认证抛错时直接拒绝，同源检查仅作为附加防线。
- `openspec init` 只由用户点击按钮或确认弹窗触发，不接收自由路径；接口只接收 `workspaceId`，真实目录由宿主反查。
- 撤销删除前对每个路径做 realpath 包含性校验，确保不会删除目标目录之外的文件。

## 开发

```sh
npm test
# node --test test/*.test.js，共 21 个用例，不需要安装依赖
```

代码结构：`index.js` 是 Host 路由与认证，`client.js` 是 Web UI，`lib/openspec.js` 负责 OpenSpec 检测、初始化与撤销。

更多实现细节见 [docs/DETAIL.md](docs/DETAIL.md)。

## 许可证

[MIT](LICENSE)
