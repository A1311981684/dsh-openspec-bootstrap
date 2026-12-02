# dsh-openspec-bootstrap 说明

## 做什么

把 OpenSpec 的 DSH 初始化动作接到 DSH Web 的两个位置：

1. 新建工作区后弹窗询问是否初始化。选项为“初始化”“暂不”“初始化并以后都自动”。
2. 已有工作区的会话输入框工具行右侧显示按钮。未初始化显示“初始化 OpenSpec”，部分初始化显示“修复 OpenSpec 初始化”，已完整初始化则不显示。

按钮和弹窗都通过 Host 路由工作，前端只发送 `workspaceId`，真实目录由 Host 的 `workspaceRegistry` 反查，再按“从工作区目录向上找最近 `.git`（目录或文件）”的规则解析目标目录。

## 会生成什么

执行 `openspec init --tools dsh --scope project` 后，目标目录会出现：

- `openspec/config.yaml`
- `openspec/specs/`、`openspec/changes/`
- `.agents/skills/openspec-*/SKILL.md`
- `.agents/skills/.openspec-target`（内容 `dsh`）

DSH 会自动发现目标目录下的 `.agents/skills`。

## 自动模式

弹窗中选择“初始化并以后都自动”会写入浏览器 localStorage：

```text
dsh-openspec-bootstrap:auto-init = 1
```

此后新建工作区会直接初始化，成功不提示；失败则弹窗显示错误。想恢复每次询问，在浏览器开发者工具中删除该键。

## 限制与注意

- Host 侧在 DSH 宿主 Node 进程中执行 `openspec`，不受 DSH 文件沙箱约束。这是必要的，因为目标目录常在沙箱根之外；插件通过只接受 `workspaceId` 并自行校验同源来限制访问面。
- Host 路由会检查 `Origin` 与请求 `Host` 同源；不同源返回 403。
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
