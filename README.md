# dsh-openspec-bootstrap

DSH Web 插件：为新工作区或已有工作区执行 `openspec init --tools dsh --scope project`。

- 新建工作区后弹窗询问，可勾选“以后都自动”。
- 会话输入框下方显示初始化/修复按钮；已初始化时隐藏。
- 目标目录自动取工作区最近的 `.git` 根（worktree 文件也认），找不到则用工作区目录。

安装由 DSH 主代理完成。插件配置：

```yaml
openspecPath: ""      # 空 = 自动查找 PATH、~/.local/bin/openspec
timeoutMs: 120000
```

完整说明见 [docs/DETAIL.md](docs/DETAIL.md)。

测试：

```sh
npm test
# 等价于 node --test test/*.test.js，不需要安装依赖
```
