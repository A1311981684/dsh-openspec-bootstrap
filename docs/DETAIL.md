# dsh-openspec-bootstrap 说明

## 做什么

把 OpenSpec 的 DSH 初始化动作接到 DSH Web 的两个位置：

1. 新建工作区后弹窗询问是否初始化。选项为“初始化”“暂不”“初始化并以后都自动”。
2. 已有工作区的会话输入框工具行右侧显示按钮。未初始化且检测不到可用 OpenSpec 2.x 时显示灰态“未安装 OpenSpec”，可查看安装方式和查找位置；未初始化且 OpenSpec 可用时显示“初始化 OpenSpec”；已初始化且可安全撤销时显示“撤销初始化”；已初始化但不提供撤销时显示灰态“OpenSpec 已初始化”，按钮可点击查看目标目录、技能状态和不能撤销的原因，并可在缺少项目内技能时补齐。

按钮和弹窗都通过 Host 路由工作，前端发送 `workspaceId`（会话内额外带 `sessionId`，用于继承该会话的沙箱与审批策略），真实目录由 Host 的 `workspaceRegistry` 反查，再按“从工作区目录向上找最近 `.git`（目录或文件）”的规则解析目标目录。

按钮悬浮会显示将执行的 `openspec init --tools dsh` 和解析后的目标目录；自动模式静默初始化后会显示 6 秒、可点击关闭的非模态提示，失败时同时弹窗。

## 未安装 OpenSpec

当状态接口返回 `binary.ok === false` 且目标目录尚未初始化时，会话按钮显示灰态“未安装 OpenSpec”。悬浮提示和点击后的说明弹窗都会给出两种安装方式：

```sh
curl -fsSL https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/scripts/binary/install.sh | sh
npm install -g @fission-ai/openspec@latest
```

说明弹窗会列出 Host 本次查找过的位置（最多展示 6 条，超出时显示总数），并提供“重新检测”。重新检测仍不可用时弹窗保留并提示“仍未检测到”；检测到可用二进制后关闭弹窗并刷新按钮。新建工作区如果检测不到二进制，不会执行初始化（自动模式也一样），而是直接打开该说明弹窗；已初始化的工作区不受影响，撤销也不依赖二进制。

## 会生成什么

执行 `openspec init --tools dsh --scope project` 后，目标目录会出现：

- `openspec/config.yaml`
- `openspec/specs/`、`openspec/changes/`
- `.agents/skills/openspec-*/SKILL.md`
- `.agents/skills/.openspec-target`（内容 `dsh`）

DSH 会自动发现目标目录下的 `.agents/skills`。

## 初始化判定

只要 `<target>/openspec/config.yaml` 存在，就视为已初始化；这是 OpenSpec 自己的根标记。项目内 `.agents/skills` 和全局 `~/.agents/skills` 都是可选技能面：项目内缺少 `openspec*/SKILL.md` 只会在信息弹窗中提示，不再显示“修复 OpenSpec 初始化”，也不会影响已初始化状态判定。

## 自动模式

弹窗中选择“初始化并以后都自动”会写入浏览器 localStorage：

```text
dsh-openspec-bootstrap:auto-init = 1
```

此后新建工作区会直接初始化，成功不提示；失败则弹窗显示错误。想恢复每次询问，在浏览器开发者工具中删除该键。

自动模式开启时，会话输入框右侧还会显示一个小标签“自动初始化：开”。点击标签会删除该 localStorage 键并恢复每次询问；toast 中的“以后改为每次询问”链接使用同一状态，两处会同步更新。

## 撤销初始化

每次成功执行 `openspec init` 后，插件会在目标目录写入回执：

```text
.agents/skills/.openspec-bootstrap.json
```

回执记录这次初始化新建的 `openspec/`、`.agents/`、`.agents/skills/`、OpenSpec 技能目录、`.openspec-target` 以及 `config.yaml` 的 SHA-256。重复初始化会覆盖回执，只记录最近一次新造出的内容。

有回执时，撤销只处理回执记录且当前仍存在的路径；用户另外创建的文件和技能目录不会删除。没有回执的老目录只有在完全符合干净初始化空骨架时才允许撤销：

- `openspec/config.yaml` 的哈希与 OpenSpec 2.2.0 标准模板一致，并包含模板特征。
- `openspec/specs/.gitkeep`、`openspec/changes/archive/.gitkeep` 仍在。
- 项目内没有技能也可以撤销；若存在 `.agents/skills/`，只清理其中的 `openspec*` 技能目录或 `.openspec-target`。

以下情况一律拒绝撤销，并在按钮 tooltip 或接口错误中说明原因：

- `openspec/specs` 或 `openspec/changes` 下有 `.gitkeep` 以外的文件，或 `changes` 下有 `archive` 以外的目录：`user_content`。
- `config.yaml` 与回执记录或标准模板不一致：`config_modified`。
- 没有回执且目录不是严格空骨架：`not_recorded_with_content`。
- 目标没有 OpenSpec 初始化：`not_initialized` / `nothing_to_undo`。

撤销按“先 `openspec/`，再技能目录和 `.openspec-target`，最后回执”的顺序逐个删除。每个路径删除前都会做 realpath 包含性校验，确保落在目标目录内；单条失败不会中断其余删除，接口返回 `removed` 与 `failed` 汇总。删除完成后不会残留 `openspec/` 或 `.agents/skills/openspec*`，也不会 `rm -rf` 整个项目目录。

## 限制与注意

## 沙箱与审批

- 初始化命令和撤销删除都通过 `ctx.shell` 在沙箱执行器里运行，不再直接调用 `child_process` 或 `node:fs`。
- 会话内触发时：用 `ctx.sandboxPolicy.resolve({ session })` 继承该会话当前的沙箱模式（只读 / 工作区内修改 / 完全访问）；目标目录不在会话可写根下时，执行期间用 `registerWritableRoot` 临时授权，执行完立刻释放。
- 新建工作区弹窗 / 自动模式触发时还没有会话：使用部署默认沙箱模式，边界设成正要初始化的工作区目录。
- 审批：`ctx.approval.request` 要求会话有 open turn，浏览器点击场景通常不满足，因此插件按会话的审批策略分支——策略为 `ask` 时先弹插件内的确认框，确认后才带 `confirmed: true` 发起请求；策略为 `never` 时允许一键执行。接口层也会校验：`ask` 且未确认直接返回 412 `confirmation_required`，不执行任何命令。
- 宿主没有提供沙箱策略或 shell 执行器时直接拒绝（fail closed），不会回退到不受约束的执行方式。
- 同一目标目录的并发初始化会合并成一次执行。
- 本机接口在处理业务前统一调用 `ctx.connection.requestRejection`；拿不到 `connection` 或认证抛错时直接拒绝（fail closed）。`Origin` 与请求 `Host` 的同源检查保留为附加防线，不同源返回 403。
- 同一目标目录的并发初始化会合并成一次执行。
- 只使用 Node 内置模块；浏览器侧只 require 平台提供的 `react` / `react-dom`。
- 若配置了 `openspecPath`，该路径是权威值；不存在时不会静默回退到 PATH，而是返回明确错误。
- 首次加载时以工作区列表第一个 `ready` 快照为基线，已有工作区不会被当成新建而重弹。

## 配置

- `openspecPath`：OpenSpec 可执行文件路径。默认空字符串，依次查找 PATH 和 `~/.local/bin/openspec`。
- `timeoutMs`：单次初始化超时，默认 `120000`，允许 `5000`–`600000`。

## .gitignore 建议

OpenSpec 的 `openspec/` 与 `.agents/skills/` 是否提交取决于团队约定。若只把它们当作本机 Agent 辅助文件，可在项目 `.gitignore` 中加入：

```gitignore
/openspec/
/.agents/skills/
```

若希望规格与技能随仓库共享，则不要忽略这些路径。
