// dsh-openspec-bootstrap — browser half.
//
// Additive surfaces: a composer-toolbar button with a target-path tooltip, a
// page-level dialog for new workspaces, and a non-blocking auto-init toast. All
// filesystem decisions stay on the Host; this file only sends workspace ids.

window.__ModuleLoader__.load({
  id: 'dsh-openspec-bootstrap',
  factory(require) {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { createPortal } = require('react-dom')
    const { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } = React
    const h = React.createElement

    const AUTO_KEY = 'dsh-openspec-bootstrap:auto-init'
    const STATUS_PATH = 'api/openspec-bootstrap/status'
    const INIT_PATH = 'api/openspec-bootstrap/init'
    const UNDO_PATH = 'api/openspec-bootstrap/undo'
    const TITLE_ID = 'openspec-bootstrap-title'
    const INSTALL_SCRIPT_COMMAND = 'curl -fsSL https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/scripts/binary/install.sh | sh'
    const INSTALL_NPM_COMMAND = 'npm install -g @fission-ai/openspec@latest'

    const styles = {
      row: {
        display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap',
        padding: '4px 2px', fontSize: '12px', lineHeight: 1.45,
        color: 'var(--dsw-alias-label-secondary, #6b7280)',
      },
      button: {
        font: 'inherit', fontSize: '12px', lineHeight: 1.2, cursor: 'pointer',
        padding: '4px 10px', borderRadius: '6px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        background: 'var(--dsw-alias-button-elevated-fill, #f6f7f9)',
        color: 'var(--dsw-alias-label-primary, #0f1115)',
      },
      primary: {
        borderColor: 'var(--dsw-alias-brand-primary, #0f1115)',
        background: 'var(--dsw-alias-button-primary-fill, #0f1115)',
        color: 'var(--dsw-alias-label-primary-foreground, #f9fafb)', fontWeight: 600,
      },
      disabled: { opacity: 0.55, cursor: 'default' },
      toolbar: {
        font: 'inherit', fontSize: '12px', lineHeight: 1.2, cursor: 'pointer',
        padding: '4px 10px', borderRadius: '6px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        background: 'var(--dsw-alias-button-elevated-fill, #f6f7f9)',
        color: 'var(--dsw-alias-label-primary, #0f1115)',
      },
      toolbarHover: { background: 'var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05))' },
      toolbarMuted: {
        background: 'var(--dsw-alias-bg-layer-2, #f6f7f9)',
        color: 'var(--dsw-alias-label-secondary, #6b7280)',
      },
      autoTag: {
        font: 'inherit', fontSize: '12px', lineHeight: 1.2, cursor: 'pointer',
        padding: '2px 8px', borderRadius: '999px', whiteSpace: 'nowrap',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        background: 'var(--dsw-alias-bg-layer-2, #f6f7f9)',
        color: 'var(--dsw-alias-label-secondary, #6b7280)',
      },
      tooltip: {
        position: 'fixed', zIndex: 2147483100, pointerEvents: 'none',
        boxSizing: 'border-box', maxWidth: '520px', padding: '8px 10px',
        borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        background: 'var(--dsw-alias-bg-layer-3, #fff)',
        color: 'var(--dsw-alias-label-primary, #0f1115)',
        boxShadow: '0 8px 24px rgba(0,0,0,.18)', fontSize: '12px', lineHeight: 1.5,
      },
      tooltipLine: { overflowWrap: 'anywhere', wordBreak: 'break-all' },
      tooltipCode: {
        marginTop: '3px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        color: 'var(--dsw-alias-label-primary, #0f1115)',
        overflowWrap: 'anywhere', wordBreak: 'break-all',
      },
      tooltipPath: {
        marginTop: '3px', color: 'var(--dsw-alias-label-secondary, #6b7280)',
        overflowWrap: 'anywhere', wordBreak: 'break-all',
      },
      errorText: {
        color: 'var(--dsw-alias-state-error-primary, #dc2626)',
        whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxWidth: '100%',
      },
      readyText: { color: 'var(--dsw-alias-brand-primary, #0f1115)' },
      backdrop: {
        position: 'fixed', inset: 0, zIndex: 2147483000, display: 'flex',
        alignItems: 'center', justifyContent: 'center', padding: '24px',
        background: 'rgba(0, 0, 0, 0.4)', pointerEvents: 'auto',
        WebkitBackdropFilter: 'blur(2px)', backdropFilter: 'blur(2px)',
      },
      dialog: {
        width: 'min(540px, calc(100vw - 32px))', maxHeight: '82vh', overflow: 'auto',
        boxSizing: 'border-box', padding: '20px', borderRadius: '12px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        background: 'var(--dsw-alias-bg-layer-1, #fff)',
        color: 'var(--dsw-alias-label-primary, #0f1115)',
        boxShadow: '0 24px 80px rgba(0,0,0,.32)', fontFamily: 'inherit', userSelect: 'text',
      },
      title: { margin: '0 0 12px', fontSize: '16px', fontWeight: 650, lineHeight: 1.35 },
      bodyText: {
        margin: '0 0 12px', fontSize: '13px', lineHeight: 1.6,
        color: 'var(--dsw-alias-label-secondary, #6b7280)',
      },
      pathBlock: {
        display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 10px',
        alignItems: 'baseline', margin: '0 0 14px', fontSize: '12px',
      },
      label: { color: 'var(--dsw-alias-label-secondary, #6b7280)' },
      code: {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '12px', wordBreak: 'break-all', color: 'var(--dsw-alias-label-primary, #0f1115)',
      },
      commandBlock: {
        display: 'block', marginTop: '4px', marginBottom: '12px', padding: '8px 10px',
        borderRadius: '6px', border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        background: 'var(--dsw-alias-bg-layer-2, #f6f7f9)',
        whiteSpace: 'pre-wrap', userSelect: 'text',
      },
      searchedText: {
        margin: '0 0 12px', overflowWrap: 'anywhere', wordBreak: 'break-all', userSelect: 'text',
      },
      warning: {
        margin: '0 0 14px', padding: '8px 10px', borderRadius: '8px', fontSize: '12px',
        lineHeight: 1.5, color: 'var(--dsw-alias-label-primary, #0f1115)',
        background: 'var(--dsw-alias-bg-layer-3, rgba(245, 158, 11, 0.1))',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        borderLeft: '3px solid var(--dsw-static-amber-400, #fbbf24)',
      },
      errorBox: {
        margin: '0 0 16px', padding: '10px 12px', borderRadius: '8px', fontSize: '12px',
        lineHeight: 1.55, background: 'var(--dsw-alias-bg-layer-2, #fef2f2)',
        border: '1px solid var(--dsw-alias-state-error-primary, #dc2626)',
      },
      actions: { display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap', marginTop: '4px' },
      actionButton: {
        font: 'inherit', fontSize: '13px', lineHeight: 1.2, cursor: 'pointer',
        padding: '7px 13px', borderRadius: '7px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        background: 'var(--dsw-alias-button-elevated-fill, #f6f7f9)',
        color: 'var(--dsw-alias-label-primary, #0f1115)',
      },
      actionPrimary: {
        borderColor: 'var(--dsw-alias-brand-primary, #0f1115)',
        background: 'var(--dsw-alias-button-primary-fill, #0f1115)',
        color: 'var(--dsw-alias-label-primary-foreground, #f9fafb)', fontWeight: 600,
      },
      actionDanger: {
        borderColor: 'var(--dsw-alias-state-error-primary, #dc2626)',
        background: 'var(--dsw-alias-state-error-primary, #dc2626)',
        color: 'var(--dsw-alias-label-on-color, #fff)', fontWeight: 600,
      },
      actionDangerHover: { opacity: 0.88 },
      toastLayer: {
        position: 'fixed', top: '16px', right: '16px', zIndex: 2147483100,
        display: 'flex', justifyContent: 'flex-end', maxWidth: 'calc(100vw - 32px)',
        pointerEvents: 'none',
      },
      toast: {
        pointerEvents: 'auto', cursor: 'pointer', boxSizing: 'border-box',
        maxWidth: '420px', padding: '10px 12px', borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        borderLeft: '3px solid var(--dsw-alias-brand-primary, #0f1115)',
        background: 'var(--dsw-alias-bg-layer-3, #fff)',
        color: 'var(--dsw-alias-label-primary, #0f1115)',
        boxShadow: '0 12px 32px rgba(0,0,0,.18)', font: 'inherit', textAlign: 'left',
        fontSize: '12px', lineHeight: 1.5,
        overflowWrap: 'anywhere', wordBreak: 'break-all',
      },
      toastError: { borderLeftColor: 'var(--dsw-alias-state-error-primary, #dc2626)' },
      toastAction: {
        display: 'block', marginTop: '6px', padding: 0, border: 'none',
        background: 'transparent', color: 'var(--dsw-alias-brand-primary, #0f1115)',
        font: 'inherit', fontSize: '12px', lineHeight: 1.5, textAlign: 'left',
        cursor: 'pointer', pointerEvents: 'auto',
      },
    }

    function HoverTooltip(props) {
      const rect = props.rect
      const mode = props.mode ?? 'init'
      const targetPath = props.targetPath
      const sandboxMode = props.sandboxMode
      const undo = props.undo
      const reason = props.reason
      const skills = props.skills !== null && typeof props.skills === 'object' ? props.skills : {}
      const projectSkills = skills.project === true
      const globalSkills = skills.global === true
      const tooltipRef = useRef(null)
      const [position, setPosition] = useState(null)

      useLayoutEffect(() => {
        const node = tooltipRef.current
        if (node === null) return
        const height = node.getBoundingClientRect().height
        const above = rect.top >= height + 8
        setPosition({
          left: rect.left + rect.width / 2,
          top: above ? rect.top - 8 : rect.bottom + 8,
          transform: above ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
        })
      }, [rect, mode, targetPath, sandboxMode, undo, reason, projectSkills, globalSkills])

      const placement = position === null
        ? { left: rect.left + rect.width / 2, top: rect.top - 8, transform: 'translate(-50%, -100%)', visibility: 'hidden' }
        : { left: position.left, top: position.top, transform: position.transform }
      const lines = []
      if (mode === 'not-installed') {
        lines.push('未检测到 OpenSpec 2.x')
        lines.push('官方脚本（不需要 Node）：')
        lines.push(INSTALL_SCRIPT_COMMAND)
        lines.push('npm（需要 Node ≥ 22.20）：')
        lines.push(INSTALL_NPM_COMMAND)
      } else if (mode === 'undo') {
        lines.push('将删除 OpenSpec 初始化文件')
        lines.push(`目录：${targetPath}`)
        lines.push(`共 ${Number.isFinite(undo?.fileCount) ? undo.fileCount : 0} 项`)
      } else if (mode === 'info') {
        lines.push('OpenSpec 已初始化')
        lines.push(`目录：${targetPath}`)
        lines.push(`项目内技能：${projectSkills ? '有' : '无'}`)
        lines.push(`全局技能：${globalSkills ? '有' : '无'}`)
        if (reason === 'user_content') lines.push(undoReasonText(reason))
      } else if (mode === 'read-only') {
        lines.push('当前会话为只读模式，无法初始化 OpenSpec')
        lines.push(`目录：${targetPath}`)
      } else {
        lines.push('openspec init --tools dsh')
        lines.push(`目录：${targetPath}`)
        if (projectSkills) lines.push('会刷新项目内技能')
      }
      if (sandboxMode !== undefined && sandboxMode !== null) {
        lines.push(`沙箱：${sandboxModeText(sandboxMode)}`)
      }
      return createPortal(h('div', {
        ref: tooltipRef,
        role: 'tooltip',
        style: merge(styles.tooltip, placement),
      },
      lines.map((line, index) => h('div', {
        key: `${index}:${line}`,
        style: merge(
          index === 0 ? styles.tooltipLine : styles.tooltipPath,
          mode === 'not-installed' && (index === 2 || index === 4) ? styles.tooltipCode : null,
        ),
      }, line))), document.body)
    }

    function createAutoStore() {
      let state = { auto: readAutoMode() }
      const listeners = new Set()

      function setState(next) {
        if (next.auto === state.auto) return
        state = next
        for (const listener of Array.from(listeners)) {
          try {
            listener()
          } catch {
            // A render notification must not break the other subscribers.
          }
        }
      }

      return {
        getSnapshot() {
          return state
        },
        subscribe(listener) {
          if (typeof listener !== 'function') return () => {}
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        setAuto(value) {
          setState({ auto: value === true })
        },
        resetAuto() {
          clearAutoMode()
          setState({ auto: false })
        },
      }
    }

    const autoStore = createAutoStore()

    function AutoBadge(props) {
      const store = props.store
      const snapshot = useSyncExternalStore(autoStore.subscribe, autoStore.getSnapshot, autoStore.getSnapshot)
      if (!snapshot.auto) return null
      return h('button', {
        type: 'button',
        title: '点击改为每次询问',
        style: styles.autoTag,
        onClick: () => store.resetAutoMode(),
      }, '自动初始化：开')
    }

    function InitButton(props) {
      const sessionId = props.sessionId
      const useWorkspaces = props.useWorkspaces
      const workspace = useWorkspaces(snapshot => {
        const items = snapshot !== null && snapshot !== undefined && Array.isArray(snapshot.items) ? snapshot.items : []
        return items.find(item => item !== null && item !== undefined
          && Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId)) ?? null
      })
      const workspaceId = workspace === null ? undefined : workspace.workspaceId
      const workspaceIdRef = useRef(workspaceId)
      const [status, setStatus] = useState(null)
      const [phase, setPhase] = useState('idle')
      const [error, setError] = useState(null)
      const [errorKind, setErrorKind] = useState('status')
      const [refresh, setRefresh] = useState(0)
      const [anchorRect, setAnchorRect] = useState(null)
      const [undoChecking, setUndoChecking] = useState(false)
      const undoCheckingRef = useRef(false)
      const undoRequestRef = useRef(0)
      const store = props.store
      const storeSnapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
      const revision = storeSnapshot.revision ?? 0
      const seenRevisionRef = useRef(revision)

      useEffect(() => {
        if (revision === seenRevisionRef.current) return
        seenRevisionRef.current = revision
        setRefresh(value => value + 1)
      }, [revision])

      useEffect(() => {
        workspaceIdRef.current = workspaceId
        undoRequestRef.current += 1
        undoCheckingRef.current = false
        setUndoChecking(false)
      }, [workspaceId])

      useEffect(() => {
        setStatus(null)
        setError(null)
        setErrorKind('status')
        if (workspaceId === undefined || workspaceId === null) {
          setPhase('idle')
          return undefined
        }
        let alive = true
        const controller = new AbortController()
        setPhase('loading')
        fetchStatus(workspaceId, sessionId, controller.signal).then(value => {
          if (!alive) return
          setStatus(value)
          setPhase('idle')
        }).catch(cause => {
          if (!alive || cause?.name === 'AbortError') return
          setError(cause)
          setErrorKind('status')
          setPhase('error')
        })
        return () => {
          alive = false
          controller.abort()
        }
      }, [workspaceId, sessionId, refresh])

      const startInit = useCallback(async () => {
        if (workspaceId === undefined || workspaceId === null) return
        const target = workspaceId
        setError(null)
        setErrorKind('init')
        setPhase('running')
        try {
          const result = await postInit(target, sessionId)
          if (workspaceIdRef.current !== target) return
          if (result !== null && result.initialized === true) {
            setPhase('idle')
            try {
              const fresh = await fetchStatus(target, sessionId)
              if (workspaceIdRef.current === target) setStatus(fresh)
            } catch {
              if (workspaceIdRef.current === target) setStatus(result)
            }
            return
          }
          if (result !== null && typeof result === 'object') setStatus(result)
          setError(new BootstrapError('incomplete', '初始化命令执行完成，但目标目录仍缺少 OpenSpec 配置。'))
          setErrorKind('init')
          setPhase('error')
        } catch (cause) {
          if (cause?.name === 'AbortError' || workspaceIdRef.current !== target) return
          if (cause?.code === 'confirmation_required') {
            setPhase('idle')
            store.openConfirmInit(target, status, sessionId)
            return
          }
          setError(cause)
          setErrorKind('init')
          setPhase('error')
        }
      }, [workspaceId, sessionId, status, store])

      const startUndo = useCallback(async () => {
        if (workspaceId === undefined || workspaceId === null) return
        if (undoCheckingRef.current) return
        const target = workspaceId
        const requestId = undoRequestRef.current + 1
        undoRequestRef.current = requestId
        undoCheckingRef.current = true
        setUndoChecking(true)
        try {
          await store.requestUndo(target, sessionId)
        } finally {
          if (undoRequestRef.current === requestId) {
            undoCheckingRef.current = false
            setUndoChecking(false)
          }
        }
      }, [store, workspaceId, sessionId])

      if (workspaceId === undefined || workspaceId === null) return null
      if (phase === 'loading') return null
      if (phase === 'error') {
        return h('div', { style: styles.row },
          h('span', { style: styles.errorText }, `${errorKind === 'init' ? '初始化失败' : '检查失败'}：${errorSummary(error)}`),
          h('button', {
            type: 'button',
            style: styles.button,
            onClick: () => {
              if (errorKind === 'status') setRefresh(value => value + 1)
              else if (status !== null && approvalPolicyOf(status) === 'ask') store.openConfirmInit(workspaceId, status, sessionId)
              else void startInit()
            },
          }, '重试'),
        )
      }
      if (status === null) return null

      const running = phase === 'running'
      const undo = status.undo !== null && typeof status.undo === 'object' ? status.undo : null
      const skills = status.skills !== null && typeof status.skills === 'object' ? status.skills : {}
      const sandboxMode = status.sandbox !== null && typeof status.sandbox === 'object' ? status.sandbox.mode : undefined
      const mode = status.initialized !== true
        ? sandboxMode === 'read-only' ? 'read-only' : binaryUnavailable(status) ? 'not-installed' : 'init'
        : undo?.allowed === true ? 'undo' : 'info'
      const label = mode === 'undo'
        ? undoChecking ? '检查中…' : '撤销初始化'
        : mode === 'info' ? 'OpenSpec 已初始化'
          : mode === 'not-installed' ? '未安装 OpenSpec'
            : mode === 'read-only' ? '只读（无法初始化）'
              : running ? '初始化中…' : '初始化 OpenSpec'
      const targetPath = typeof status.targetPath === 'string' ? status.targetPath : ''
      const disabled = mode === 'info' || mode === 'not-installed'
        ? false
        : mode === 'read-only' ? true : running || undoChecking
      const button = h('button', {
        type: 'button',
        disabled,
        title: mode === 'read-only' ? '当前会话为只读模式，无法初始化 OpenSpec。' : undefined,
        style: merge(
          styles.toolbar,
          mode === 'info' || mode === 'not-installed' || mode === 'read-only' ? styles.toolbarMuted : null,
          anchorRect !== null && !disabled ? styles.toolbarHover : null,
          disabled ? styles.disabled : null,
        ),
        onMouseEnter: event => {
          if (!disabled) setAnchorRect(event.currentTarget.getBoundingClientRect())
        },
        onMouseLeave: () => setAnchorRect(null),
        onClick: () => {
          setAnchorRect(null)
          if (mode === 'init') {
            if (approvalPolicyOf(status) === 'ask') store.openConfirmInit(workspaceId, status, sessionId)
            else void startInit()
          }
          else if (mode === 'undo' && !running) void startUndo()
          else if (mode === 'info') store.openInfo(workspaceId, status, sessionId)
          else if (mode === 'not-installed') store.openNotInstalled(workspaceId, status, sessionId)
        },
      }, label)

      return h('div', { style: styles.row },
        button,
        anchorRect !== null
          ? h(HoverTooltip, {
            rect: anchorRect,
            mode,
            targetPath,
            sandboxMode,
            undo,
            reason: undo?.reason,
            skills,
          })
          : null,
      )
    }

    function createBootstrapStore(readWorkspaceSnapshot) {
      let state = { active: null, toast: null, revision: 0 }
      const listeners = new Set()
      const known = new Set()
      const queue = []
      let baselined = false
      let busy = false
      let disposed = false
      let closeResolve = null
      let toastTimer = null
      let undoRequest = null

      function commit(next) {
        if (next === state) return
        state = next
        for (const listener of Array.from(listeners)) {
          try {
            listener()
          } catch {
            // Render notifications must not break queue processing.
          }
        }
      }

      function setActive(active) {
        if (state.active === active) return
        commit({ ...state, active })
      }

      function setToast(toast) {
        if (state.toast === toast) return
        commit({ ...state, toast })
      }

      function showToast(text, tone, action) {
        if (disposed) return
        if (toastTimer !== null) clearTimeout(toastTimer)
        setToast({ text, tone, action })
        toastTimer = setTimeout(() => {
          toastTimer = null
          if (!disposed) setToast(null)
        }, 10000)
      }

      function dismissToast() {
        if (toastTimer !== null) {
          clearTimeout(toastTimer)
          toastTimer = null
        }
        setToast(null)
      }

      function resetAutoMode() {
        autoStore.resetAuto()
        if (toastTimer !== null) {
          clearTimeout(toastTimer)
          toastTimer = null
        }
        setToast({ text: '已改为每次询问', tone: 'ok' })
        toastTimer = setTimeout(() => {
          toastTimer = null
          if (!disposed) setToast(null)
        }, 3000)
      }

      function finishDialog() {
        const resolve = closeResolve
        closeResolve = null
        if (state.active !== null) setActive(null)
        if (resolve !== null) resolve()
      }

      function waitClose() {
        if (disposed) return Promise.resolve()
        return new Promise(resolve => {
          closeResolve = resolve
        })
      }

      function dismiss() {
        const current = state.active
        if (current !== null && current.phase === 'running') return
        finishDialog()
      }

      function retry() {
        const current = state.active
        if (current === null || current.phase === 'running') return
        if (current.mode === 'info') {
          if (current.errorKind === 'init') void fillSkills()
          return
        }
        if (current.mode === 'confirm-init') {
          if (current.errorKind === 'init') void runInit(false)
          return
        }
        if (current.mode === 'undo') {
          if (current.errorKind === 'status') void requestUndo(current.workspaceId, current.sessionId)
          else void runUndo()
          return
        }
        queue.unshift(current.workspaceId)
        finishDialog()
      }

      async function requestUndo(workspaceId, sessionId) {
        if (disposed || undoRequest !== null) return
        undoRequest = workspaceId
        try {
          const status = await fetchStatus(workspaceId, sessionId)
          if (disposed || undoRequest !== workspaceId) return
          if (status === null || typeof status !== 'object') {
            throw new BootstrapError('bad_response', '服务器返回了空响应。')
          }
          const undo = status.undo !== null && typeof status.undo === 'object' ? status.undo : null
          if (undo === null || undo.allowed !== true) {
            const workspace = findWorkspace(workspaceId)
            const error = new BootstrapError('undo_not_allowed', undoReasonText(undo?.reason))
            commit({
              ...state,
              active: {
                mode: 'undo',
                workspaceId,
                sessionId,
                workspacePath: typeof status.workspacePath === 'string' ? status.workspacePath : workspace?.path ?? '',
                targetPath: typeof status.targetPath === 'string' ? status.targetPath : workspace?.path ?? '',
                undo: null,
                sandbox: statusSandbox(status),
                approval: statusApproval(status),
                phase: 'error',
                error,
                errorKind: 'status',
              },
              revision: state.revision + 1,
            })
            return
          }
          setActive({
            mode: 'undo',
            workspaceId,
            sessionId,
            workspacePath: typeof status.workspacePath === 'string' ? status.workspacePath : '',
            targetPath: typeof status.targetPath === 'string' ? status.targetPath : '',
            undo,
            sandbox: statusSandbox(status),
            approval: statusApproval(status),
            phase: 'confirm',
            error: null,
            errorKind: null,
          })
        } catch (cause) {
          if (cause?.name === 'AbortError' || disposed || undoRequest !== workspaceId) return
          const workspace = findWorkspace(workspaceId)
          setActive({
            mode: 'undo',
            workspaceId,
            sessionId,
            workspacePath: workspace?.path ?? '',
            targetPath: workspace?.path ?? '',
            undo: null,
            phase: 'error',
            error: cause,
            errorKind: 'status',
          })
        } finally {
          if (undoRequest === workspaceId) undoRequest = null
        }
      }

      function completeActive(text) {
        const resolve = closeResolve
        closeResolve = null
        if (toastTimer !== null) {
          clearTimeout(toastTimer)
          toastTimer = null
        }
        const toast = { text, tone: 'ok', action: null }
        commit({ ...state, active: null, toast, revision: state.revision + 1 })
        toastTimer = setTimeout(() => {
          toastTimer = null
          if (!disposed) setToast(null)
        }, 10000)
        if (resolve !== null) resolve()
      }

      async function runUndo() {
        if (disposed) return
        const current = state.active
        if (current === null || current.mode !== 'undo' || current.phase === 'running') return
        setActive({ ...current, phase: 'running', error: null, errorKind: null })
        try {
          await postUndo(current.workspaceId, current.sessionId)
          if (disposed) return
          const latest = state.active
          if (latest === null || latest.mode !== 'undo' || latest.workspaceId !== current.workspaceId) return
          completeActive(`已撤销 OpenSpec 初始化：${current.targetPath}`)
        } catch (cause) {
          if (cause?.name === 'AbortError' || disposed) return
          const latest = state.active
          if (latest === null || latest.mode !== 'undo' || latest.workspaceId !== current.workspaceId) return
          if (cause?.code === 'confirmation_required') {
            setActive({ ...latest, phase: 'confirm', error: null, errorKind: null })
            return
          }
          setActive({ ...latest, phase: 'error', error: cause, errorKind: 'undo' })
        }
      }

      function openInfo(workspaceId, status, sessionId) {
        if (disposed || status === null || typeof status !== 'object' || status.initialized !== true) return
        const skills = status.skills !== null && typeof status.skills === 'object' ? status.skills : {}
        setActive({
          mode: 'info',
          workspaceId,
          sessionId,
          workspacePath: typeof status.workspacePath === 'string' ? status.workspacePath : '',
          targetPath: typeof status.targetPath === 'string' ? status.targetPath : '',
          skills,
          undo: status.undo !== null && typeof status.undo === 'object' ? status.undo : null,
          sandbox: statusSandbox(status),
          approval: statusApproval(status),
          status,
          phase: 'idle',
          error: null,
          errorKind: null,
        })
      }

      function openNotInstalled(workspaceId, status, sessionId) {
        if (disposed || status === null || typeof status !== 'object' || status.initialized === true) return
        setActive({
          mode: 'not-installed',
          workspaceId,
          sessionId,
          workspacePath: typeof status.workspacePath === 'string' ? status.workspacePath : '',
          targetPath: typeof status.targetPath === 'string' ? status.targetPath : '',
          sandbox: statusSandbox(status),
          approval: statusApproval(status),
          status,
          phase: 'idle',
          error: null,
          errorKind: null,
          rechecking: false,
          recheckMessage: null,
        })
      }

      function openConfirmInit(workspaceId, status, sessionId) {
        if (disposed) return
        const value = status !== null && typeof status === 'object' ? status : {}
        setActive({
          mode: 'confirm-init',
          workspaceId,
          sessionId,
          workspacePath: typeof value.workspacePath === 'string' ? value.workspacePath : '',
          targetPath: typeof value.targetPath === 'string' ? value.targetPath : '',
          sandbox: statusSandbox(value),
          approval: statusApproval(value),
          status: value,
          phase: 'idle',
          error: null,
          errorKind: null,
        })
      }

      async function recheckNotInstalled() {
        if (disposed) return
        const current = state.active
        if (current === null || current.mode !== 'not-installed' || current.rechecking === true) return
        setActive({ ...current, rechecking: true, recheckMessage: null })
        try {
          const status = await fetchStatus(current.workspaceId, current.sessionId)
          if (disposed) return
          const latest = state.active
          if (latest === null || latest.mode !== 'not-installed' || latest.workspaceId !== current.workspaceId) return
          if (status === null || typeof status !== 'object') {
            throw new BootstrapError('bad_response', '服务器返回了空响应。')
          }
          if (!binaryUnavailable(status)) {
            const resolve = closeResolve
            closeResolve = null
            commit({ ...state, active: null, revision: state.revision + 1 })
            if (resolve !== null) resolve()
            return
          }
          setActive({
            ...latest,
            workspacePath: typeof status.workspacePath === 'string' ? status.workspacePath : latest.workspacePath,
            targetPath: typeof status.targetPath === 'string' ? status.targetPath : latest.targetPath,
            sandbox: statusSandbox(status),
            approval: statusApproval(status),
            status,
            rechecking: false,
            recheckMessage: '仍未检测到',
          })
        } catch (cause) {
          if (cause?.name === 'AbortError' || disposed) return
          const latest = state.active
          if (latest === null || latest.mode !== 'not-installed' || latest.workspaceId !== current.workspaceId) return
          setActive({ ...latest, rechecking: false, recheckMessage: `重新检测失败：${errorSummary(cause)}` })
        }
      }

      async function fillSkills() {
        if (disposed) return
        const current = state.active
        if (current === null || current.mode !== 'info' || current.phase === 'running') return
        setActive({ ...current, phase: 'running', error: null, errorKind: null })
        try {
          const result = await postInit(current.workspaceId, current.sessionId)
          if (disposed) return
          const latest = state.active
          if (latest === null || latest.mode !== 'info' || latest.workspaceId !== current.workspaceId) return
          const resultSkills = result !== null && result.skills !== null && typeof result.skills === 'object'
            ? result.skills
            : null
          if (resultSkills?.project === true) {
            completeActive('已补齐项目内 DSH 技能')
            return
          }
          setActive({
            ...latest,
            phase: 'error',
            errorKind: 'init',
            error: new BootstrapError('incomplete', '初始化命令执行完成，但项目内仍未发现 DSH 技能。'),
          })
        } catch (cause) {
          if (cause?.name === 'AbortError' || disposed) return
          const latest = state.active
          if (latest === null || latest.mode !== 'info' || latest.workspaceId !== current.workspaceId) return
          if (cause?.code === 'confirmation_required') {
            setActive({ ...latest, mode: 'confirm-init', phase: 'idle', error: null, errorKind: null })
            return
          }
          setActive({ ...latest, phase: 'error', error: cause, errorKind: 'init' })
        }
      }

      function findWorkspace(workspaceId) {
        let snapshot
        try {
          snapshot = readWorkspaceSnapshot()
        } catch {
          return undefined
        }
        const items = snapshot !== null && snapshot !== undefined && Array.isArray(snapshot.items) ? snapshot.items : []
        return items.find(item => item !== null && item !== undefined && item.workspaceId === workspaceId)
      }

      async function handleWorkspace(workspaceId) {
        const workspace = findWorkspace(workspaceId)
        if (workspace === undefined || workspace === null) return

        let status
        try {
          status = await fetchStatus(workspaceId, undefined)
        } catch (cause) {
          if (cause?.name === 'AbortError' || disposed) return
          setActive({
            workspaceId, workspacePath: workspace.path, targetPath: workspace.path,
            phase: 'error', error: cause, errorKind: 'status',
          })
          await waitClose()
          return
        }
        if (disposed || status.initialized) return

        const base = {
          workspaceId,
          sessionId: undefined,
          workspacePath: status.workspacePath || workspace.path,
          targetPath: status.targetPath || workspace.path,
          sandbox: statusSandbox(status),
          approval: statusApproval(status),
          status,
        }

        if (binaryUnavailable(status)) {
          setActive({
            ...base,
            mode: 'not-installed',
            phase: 'idle',
            error: null,
            errorKind: null,
            rechecking: false,
            recheckMessage: null,
          })
          await waitClose()
          return
        }

        if (readAutoMode()) {
          if (base.sandbox !== null && typeof base.sandbox === 'object' && base.sandbox.mode === 'read-only') {
            const error = new BootstrapError('sandbox_read_only', '当前部署为只读模式，无法初始化 OpenSpec。')
            showToast(`自动初始化 OpenSpec 失败：${errorSummary(error)}`, 'error')
            return
          }
          try {
            const result = await postInit(workspaceId, undefined)
            if (disposed) return
            if (result !== null && result.initialized === true) {
              showToast(`已自动初始化 OpenSpec：${base.targetPath}`, 'ok', 'reset-auto')
              return
            }
            const error = new BootstrapError('incomplete', '初始化命令执行完成，但目标目录仍缺少 OpenSpec 配置。')
            setActive({ ...base, phase: 'error', error, errorKind: 'init' })
            showToast(`自动初始化 OpenSpec 失败：${errorSummary(error)}`, 'error')
            await waitClose()
            return
          } catch (cause) {
            if (cause?.name === 'AbortError' || disposed) return
            setActive({ ...base, phase: 'error', error: cause, errorKind: 'init' })
            showToast(`自动初始化 OpenSpec 失败：${errorSummary(cause)}`, 'error')
            await waitClose()
            return
          }
        }

        setActive({ ...base, phase: 'ask' })
        await waitClose()
      }

      async function pump() {
        if (busy || disposed) return
        busy = true
        try {
          while (!disposed) {
            const workspaceId = queue.shift()
            if (workspaceId === undefined) break
            await handleWorkspace(workspaceId)
          }
        } finally {
          busy = false
          if (!disposed && queue.length > 0) void pump()
        }
      }

      function enqueue(workspaceId) {
        if (typeof workspaceId !== 'string' || workspaceId.length === 0) return
        if (queue.includes(workspaceId)) return
        queue.push(workspaceId)
        void pump()
      }

      function ingest(snapshot) {
        if (disposed || snapshot === undefined || snapshot === null || snapshot.phase !== 'ready') return
        const items = Array.isArray(snapshot.items) ? snapshot.items : []
        if (!baselined) {
          baselined = true
          for (const item of items) known.add(item.workspaceId)
          return
        }
        for (const item of items) {
          if (known.has(item.workspaceId)) continue
          known.add(item.workspaceId)
          enqueue(item.workspaceId)
        }
      }

      async function runInit(enableAuto) {
        if (disposed) return
        const current = state.active
        if (current === null || current.phase === 'running') return
        const sandboxMode = current.sandbox !== null && typeof current.sandbox === 'object'
          ? current.sandbox.mode
          : current.status !== null && typeof current.status === 'object'
            && current.status.sandbox !== null && typeof current.status.sandbox === 'object'
            ? current.status.sandbox.mode
            : undefined
        if (sandboxMode === 'read-only') {
          setActive({
            ...current,
            phase: 'error',
            errorKind: 'init',
            error: new BootstrapError('sandbox_read_only', '当前沙箱为只读模式，无法初始化 OpenSpec。'),
          })
          return
        }
        if (enableAuto) writeAutoMode()
        setActive({ ...current, phase: 'running', error: null, errorKind: null })
        try {
          const result = await postInit(current.workspaceId, current.sessionId)
          if (disposed) return
          const latest = state.active
          if (latest === null || latest.workspaceId !== current.workspaceId) return
          if (result !== null && result.initialized === true) {
            finishDialog()
            if (!disposed) commit({ ...state, revision: state.revision + 1 })
            return
          }
          setActive({ ...latest, phase: 'error', errorKind: 'init', error: new BootstrapError('incomplete', '初始化命令执行完成，但目标目录仍缺少 OpenSpec 配置。') })
        } catch (cause) {
          if (cause?.name === 'AbortError' || disposed) return
          const latest = state.active
          if (latest === null || latest.workspaceId !== current.workspaceId) return
          if (cause?.code === 'confirmation_required') {
            setActive({ ...latest, mode: 'confirm-init', phase: 'idle', error: null, errorKind: null })
            return
          }
          setActive({ ...latest, phase: 'error', error: cause, errorKind: 'init' })
        }
      }

      function dispose() {
        if (disposed) return
        disposed = true
        queue.length = 0
        if (toastTimer !== null) {
          clearTimeout(toastTimer)
          toastTimer = null
        }
        const resolve = closeResolve
        closeResolve = null
        if (resolve !== null) resolve()
        listeners.clear()
      }

      return {
        getSnapshot() {
          return state
        },
        subscribe(listener) {
          if (typeof listener !== 'function') return () => {}
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        ingest,
        dispose,
        initialize() {
          return runInit(false)
        },
        initializeAuto() {
          return runInit(true)
        },
        dismiss,
        retry,
        dismissToast,
        resetAutoMode,
        requestUndo,
        openInfo,
        openNotInstalled,
        openConfirmInit,
        recheckNotInstalled,
        fillSkills,
        undo() {
          return runUndo()
        },
      }
    }

    function DangerButton(props) {
      const [hovered, setHovered] = useState(false)
      const disabled = props.disabled === true
      return h('button', {
        ref: props.buttonRef,
        type: 'button',
        disabled,
        style: merge(
          styles.actionButton,
          styles.actionDanger,
          disabled ? styles.disabled : null,
          hovered && !disabled ? styles.actionDangerHover : null,
        ),
        onMouseEnter: () => setHovered(true),
        onMouseLeave: () => setHovered(false),
        onClick: props.onClick,
      }, props.children)
    }

    function InitDialog(props) {
      const store = props.store
      const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
      const active = snapshot.active
      const primaryRef = useRef(null)

      useEffect(() => {
        if (active === null) return undefined
        const onKey = event => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          store.dismiss()
        }
        document.addEventListener('keydown', onKey, true)
        return () => document.removeEventListener('keydown', onKey, true)
      }, [active, store])

      useEffect(() => {
        if (active === null || active.phase === 'running') return undefined
        const timer = setTimeout(() => {
          if (primaryRef.current !== null) primaryRef.current.focus()
        }, 0)
        return () => clearTimeout(timer)
      }, [active])

      if (active === null) return null

      const running = active.phase === 'running'
      const isError = active.phase === 'error'
      const isUndo = active.mode === 'undo'
      const isInfo = active.mode === 'info'
      const isNotInstalled = active.mode === 'not-installed'
      const isConfirmInit = active.mode === 'confirm-init'
      const sandboxMode = active.sandbox !== null && typeof active.sandbox === 'object'
        ? active.sandbox.mode
        : active.status !== null && typeof active.status === 'object'
          && active.status.sandbox !== null && typeof active.status.sandbox === 'object'
          ? active.status.sandbox.mode
          : undefined
      const readOnly = sandboxMode === 'read-only'
      const infoSkills = active.skills !== null && typeof active.skills === 'object' ? active.skills : {}
      const projectSkills = infoSkills.project === true
      const globalSkills = infoSkills.global === true
      const infoBinaryMissing = binaryUnavailable(active.status)
      const binaryInfo = active.status !== null && typeof active.status === 'object'
        && active.status.binary !== null && typeof active.status.binary === 'object'
        ? active.status.binary
        : {}
      const searched = Array.isArray(binaryInfo.searched)
        ? binaryInfo.searched.filter(path => typeof path === 'string')
        : []
      const visibleSearched = searched.slice(0, 6)
      const searchedSummary = visibleSearched.length === 0
        ? '无'
        : `${visibleSearched.join('、')}${searched.length > 6 ? ` 等 ${searched.length} 处` : ''}`
      const title = isNotInstalled
        ? '未检测到 OpenSpec'
        : isUndo
          ? isError ? '撤销 OpenSpec 初始化失败' : '撤销 OpenSpec 初始化？'
          : isInfo
            ? 'OpenSpec 已初始化'
            : isConfirmInit
              ? isError ? 'OpenSpec 初始化失败' : '初始化 OpenSpec？'
              : isError
                ? active.errorKind === 'status' ? '无法检查 OpenSpec 状态' : 'OpenSpec 初始化失败'
                : '给这个工作区初始化 OpenSpec？'

      let content
      if (isUndo) {
        content = isError
          ? h('div', { style: styles.errorBox },
            h('div', { style: styles.errorText }, errorSummary(active.error)),
            h('div', { style: { marginTop: '6px', color: 'var(--dsw-alias-label-secondary, #6b7280)', fontSize: '11px' } },
              active.targetPath || active.workspacePath))
          : h(React.Fragment, null,
            h('p', { style: styles.bodyText }, '只删除本插件写入的 OpenSpec 配置和技能文件，项目代码不受影响。'),
            h('div', { style: styles.pathBlock },
              h('span', { style: styles.label }, '目标目录'),
              h('code', { style: styles.code }, active.targetPath),
              h('span', { style: styles.label }, '将删除'),
              h('code', { style: styles.code }, `共 ${Number.isFinite(active.undo?.fileCount) ? active.undo.fileCount : 0} 项`),
              h('span', { style: styles.label }, '记录'),
              h('code', { style: styles.code }, active.undo?.recorded === true ? '已记录（本插件创建）' : '无回执（按内容判断为空骨架）'),
              sandboxMode !== undefined
                ? h(React.Fragment, null,
                  h('span', { style: styles.label }, '沙箱模式'),
                  h('span', null, sandboxModeText(sandboxMode)))
                : null))
      } else if (isInfo) {
        content = h(React.Fragment, null,
          isError
            ? h('div', { style: styles.errorBox }, h('div', { style: styles.errorText }, errorSummary(active.error)))
            : null,
          h('div', { style: styles.pathBlock },
            h('span', { style: styles.label }, '目标目录'),
            h('code', { style: styles.code }, active.targetPath),
            h('span', { style: styles.label }, '项目内技能'),
            h('span', null, projectSkills ? '有' : '无'),
            h('span', { style: styles.label }, '全局技能'),
            h('span', null, globalSkills ? '有' : '无'),
            sandboxMode !== undefined
              ? h(React.Fragment, null,
                h('span', { style: styles.label }, '沙箱模式'),
                h('span', null, sandboxModeText(sandboxMode)))
              : null,
            h('span', { style: styles.label }, '不能撤销'),
            h('span', null, undoReasonText(active.undo?.reason))),
          !isError && !projectSkills && infoBinaryMissing
            ? h('p', { style: styles.bodyText }, '未检测到 OpenSpec，安装后才能补齐项目内技能。')
            : null,
          !isError && !projectSkills && !infoBinaryMissing && readOnly
            ? h('p', { style: styles.bodyText }, '当前会话为只读模式，无法补齐项目内 DSH 技能。')
            : null,
          !isError && !projectSkills && !infoBinaryMissing && !readOnly
            ? h('p', { style: styles.bodyText }, '补齐只会新增项目内的 DSH 技能，不会删除现有规格、变更或其他文件。')
            : null)
      } else if (isNotInstalled) {
        content = h(React.Fragment, null,
          h('p', { style: styles.bodyText }, '初始化需要用 OpenSpec 命令行。安装后回到这里点「重新检测」即可。'),
          h('div', { style: { marginBottom: '12px' } },
            h('div', { style: styles.label }, '官方脚本（不需要 Node）'),
            h('code', { style: merge(styles.code, styles.commandBlock) }, INSTALL_SCRIPT_COMMAND)),
          h('div', { style: { marginBottom: '12px' } },
            h('div', { style: styles.label }, 'npm（需要 Node ≥ 22.20）'),
            h('code', { style: merge(styles.code, styles.commandBlock) }, INSTALL_NPM_COMMAND)),
          h('div', { style: styles.searchedText }, `已查找位置：${searchedSummary}`),
          active.recheckMessage !== null && active.recheckMessage !== undefined
            ? h('div', { style: styles.warning }, active.recheckMessage)
            : null)
      } else if (isConfirmInit) {
        content = isError
          ? h('div', { style: styles.errorBox },
            h('div', { style: styles.errorText }, errorSummary(active.error)),
            h('div', { style: { marginTop: '6px', color: 'var(--dsw-alias-label-secondary, #6b7280)', fontSize: '11px' } },
              active.targetPath || active.workspacePath))
          : h(React.Fragment, null,
            h('p', { style: styles.bodyText }, '将在目标目录执行 openspec init --tools dsh，生成 OpenSpec 配置与 DSH Agent Skills。'),
            h('div', { style: styles.pathBlock },
              h('span', { style: styles.label }, '目标目录'),
              h('code', { style: styles.code }, active.targetPath),
              h('span', { style: styles.label }, '沙箱模式'),
              h('span', null, sandboxModeText(sandboxMode))))
      } else {
        content = isError
          ? h('div', { style: styles.errorBox },
            h('div', { style: styles.errorText }, errorSummary(active.error)),
            h('div', { style: { marginTop: '6px', color: 'var(--dsw-alias-label-secondary, #6b7280)', fontSize: '11px' } },
              active.workspacePath))
          : h(React.Fragment, null,
            h('p', { style: styles.bodyText }, '将在目标目录执行 openspec init --tools dsh，生成 OpenSpec 配置与 DSH Agent Skills。'),
            h('div', { style: styles.pathBlock },
              h('span', { style: styles.label }, '工作区'),
              h('code', { style: styles.code }, active.workspacePath),
              active.targetPath !== active.workspacePath
                ? h(React.Fragment, null,
                  h('span', { style: styles.label }, '目标仓库根'),
                  h('code', { style: styles.code }, active.targetPath))
                : null,
              sandboxMode !== undefined
                ? h(React.Fragment, null,
                  h('span', { style: styles.label }, '沙箱模式'),
                  h('span', null, sandboxModeText(sandboxMode)))
                : null),
            active.status !== undefined && active.status !== null && active.status.binary !== undefined
              && active.status.binary !== null && active.status.binary.ok === false
              ? h('div', { style: styles.warning },
                '未找到可用的 OpenSpec 2.x。请检查插件配置 openspecPath、PATH 或 ~/.local/bin/openspec；点击初始化会显示具体错误。')
              : null,
            readOnly
              ? h('div', { style: styles.warning }, '当前沙箱为只读模式，无法初始化 OpenSpec。')
              : null)
      }

      let actions
      if (isInfo) {
        actions = isError
          ? [
            h('button', {
              key: 'retry', ref: primaryRef, type: 'button', style: merge(styles.actionButton, styles.actionPrimary),
              onClick: store.retry,
            }, '重试'),
            h('button', {
              key: 'close', type: 'button', style: styles.actionButton, onClick: store.dismiss,
            }, '关闭'),
          ]
          : [
            !projectSkills && !infoBinaryMissing
              ? h('button', {
                key: 'fill', ref: readOnly ? null : primaryRef, type: 'button', disabled: running || readOnly,
                title: readOnly ? '当前会话为只读模式，无法初始化 OpenSpec。' : undefined,
                style: merge(styles.actionButton, styles.actionPrimary, running || readOnly ? styles.disabled : null),
                onClick: () => { void store.fillSkills() },
              }, readOnly ? '只读（无法初始化）' : running ? '补齐中…' : '在项目内补齐 DSH 技能')
              : null,
            h('button', {
              key: 'close', ref: projectSkills || infoBinaryMissing || readOnly ? primaryRef : null, type: 'button', disabled: running,
              style: merge(styles.actionButton, running ? styles.disabled : null),
              onClick: store.dismiss,
            }, '关闭'),
          ].filter(Boolean)
      } else if (isNotInstalled) {
        actions = [
          h('button', {
            key: 'recheck', ref: primaryRef, type: 'button', disabled: active.rechecking === true,
            style: merge(styles.actionButton, styles.actionPrimary, active.rechecking === true ? styles.disabled : null),
            onClick: () => { void store.recheckNotInstalled() },
          }, active.rechecking === true ? '检测中…' : '重新检测'),
          h('button', {
            key: 'close', type: 'button', style: styles.actionButton, onClick: store.dismiss,
          }, '关闭'),
        ]
      } else if (isError) {
        actions = [
          h('button', {
            key: 'retry', ref: primaryRef, type: 'button', style: merge(styles.actionButton, styles.actionPrimary),
            onClick: store.retry,
          }, '重试'),
          h('button', {
            key: 'close', type: 'button', style: styles.actionButton, onClick: store.dismiss,
          }, '关闭'),
        ]
      } else if (isUndo) {
        actions = [
          h(DangerButton, {
            key: 'undo', buttonRef: primaryRef, disabled: running,
            onClick: () => { void store.undo() },
          }, running ? '撤销中…' : '撤销'),
          h('button', {
            key: 'cancel', type: 'button', disabled: running,
            style: merge(styles.actionButton, running ? styles.disabled : null),
            onClick: store.dismiss,
          }, '取消'),
        ]
      } else if (isConfirmInit) {
        actions = [
          h('button', {
            key: 'init', ref: primaryRef, type: 'button', disabled: running || readOnly,
            title: readOnly ? '当前会话为只读模式，无法初始化 OpenSpec。' : undefined,
            style: merge(styles.actionButton, styles.actionPrimary, running || readOnly ? styles.disabled : null),
            onClick: () => { void store.initialize() },
          }, readOnly ? '只读（无法初始化）' : running ? '初始化中…' : '初始化'),
          h('button', {
            key: 'cancel', type: 'button', disabled: running,
            style: merge(styles.actionButton, running ? styles.disabled : null),
            onClick: store.dismiss,
          }, '取消'),
        ]
      } else {
        actions = [
          h('button', {
            key: 'init', ref: primaryRef, type: 'button', disabled: running || readOnly,
            title: readOnly ? '当前会话为只读模式，无法初始化 OpenSpec。' : undefined,
            style: merge(styles.actionButton, styles.actionPrimary, running || readOnly ? styles.disabled : null),
            onClick: () => { void store.initialize() },
          }, readOnly ? '只读（无法初始化）' : running ? '初始化中…' : '初始化'),
          h('button', {
            key: 'later', type: 'button', disabled: running, style: merge(styles.actionButton, running ? styles.disabled : null),
            onClick: store.dismiss,
          }, '暂不'),
          h('button', {
            key: 'auto', type: 'button', disabled: running || readOnly,
            title: readOnly ? '当前沙箱为只读模式，无法初始化 OpenSpec。' : undefined,
            style: merge(styles.actionButton, running || readOnly ? styles.disabled : null),
            onClick: () => { void store.initializeAuto() },
          }, '初始化并以后都自动'),
        ]
      }

      const overlay = h('div', {
        style: styles.backdrop,
        onMouseDown: event => {
          if (event.target === event.currentTarget) store.dismiss()
        },
      },
      h('div', {
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': TITLE_ID,
        tabIndex: -1,
        style: styles.dialog,
        onMouseDown: event => event.stopPropagation(),
      },
      h('h2', { id: TITLE_ID, style: styles.title }, title),
      content,
      h('div', { style: styles.actions }, actions)))

      return createPortal(overlay, document.body)
    }

    function BootstrapToast(props) {
      const store = props.store
      const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
      const toast = snapshot.toast
      if (toast === null) return null
      return createPortal(
        h('div', { role: 'status', 'aria-live': 'polite', style: styles.toastLayer },
          h('div', {
            role: 'button',
            tabIndex: 0,
            title: '点击关闭',
            style: merge(styles.toast, toast.tone === 'error' ? styles.toastError : null),
            onClick: store.dismissToast,
            onKeyDown: event => {
              if (event.target !== event.currentTarget) return
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              store.dismissToast()
            },
          },
          toast.text,
          toast.action === 'reset-auto'
            ? h('button', {
              type: 'button',
              style: styles.toastAction,
              onClick: event => {
                event.stopPropagation()
                store.resetAutoMode()
              },
            }, '以后改为每次询问')
            : null)),
        document.body,
      )
    }

    function fetchStatus(workspaceId, sessionId, signal) {
      const query = new URLSearchParams({ workspaceId })
      if (typeof sessionId === 'string' && sessionId.length > 0) query.set('sessionId', sessionId)
      return requestJson(`${STATUS_PATH}?${query.toString()}`, signal === undefined ? {} : { signal })
    }

    function postInit(workspaceId, sessionId, signal) {
      const body = { workspaceId, confirmed: true }
      if (typeof sessionId === 'string' && sessionId.length > 0) body.sessionId = sessionId
      const options = {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }
      if (signal !== undefined) options.signal = signal
      return requestJson(INIT_PATH, options)
    }

    function postUndo(workspaceId, sessionId, signal) {
      const body = { workspaceId, confirmed: true }
      if (typeof sessionId === 'string' && sessionId.length > 0) body.sessionId = sessionId
      const options = {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }
      if (signal !== undefined) options.signal = signal
      return requestJson(UNDO_PATH, options)
    }

    async function requestJson(path, options) {
      let response
      try {
        response = await fetch(path, {
          credentials: 'same-origin',
          ...options,
          headers: { accept: 'application/json', ...(options.headers ?? {}) },
        })
      } catch (cause) {
        if (cause?.name === 'AbortError') throw cause
        throw new BootstrapError('network_error', cause instanceof Error ? cause.message : String(cause))
      }
      let text = ''
      try {
        text = await response.text()
      } catch (cause) {
        if (cause?.name === 'AbortError') throw cause
        throw new BootstrapError('network_error', cause instanceof Error ? cause.message : String(cause))
      }
      let body = null
      if (text.trim().length > 0) {
        try {
          body = JSON.parse(text)
        } catch {
          throw new BootstrapError('bad_response', `服务器返回了非 JSON 响应（HTTP ${response.status}）。`, { raw: tailText(text, 200) })
        }
      }
      if (!response.ok || (body !== null && body.ok === false)) {
        const detail = body !== null && body.error !== null && typeof body.error === 'object' ? body.error : null
        throw new BootstrapError(
          detail?.code ?? `http_${response.status}`,
          detail?.message ?? `请求失败（HTTP ${response.status}）。`,
          detail ?? undefined,
        )
      }
      if (body === null || typeof body !== 'object') {
        throw new BootstrapError('bad_response', '服务器返回了空响应。')
      }
      return body
    }

    function errorSummary(error) {
      if (error === null || error === undefined) return '未知错误'
      const code = error.code ?? error.details?.code ?? 'request_failed'
      const message = error.message ?? String(error)
      const details = error.details
      const stderr = details !== null && details !== undefined && typeof details.stderr === 'string'
        ? details.stderr
        : typeof error.stderr === 'string' ? error.stderr : ''
      const tail = stderr.trim().length > 0 ? `\n${tailText(stderr, 600)}` : ''
      return `${code}：${message}${tail}`
    }

    function binaryUnavailable(status) {
      return status !== null && typeof status === 'object'
        && status.binary !== null && typeof status.binary === 'object'
        && status.binary.ok === false
    }

    function statusSandbox(status) {
      const sandbox = status !== null && typeof status === 'object' ? status.sandbox : null
      if (sandbox === null || typeof sandbox !== 'object') return null
      return { mode: sandbox.mode, workspaceRoot: sandbox.workspaceRoot, source: sandbox.source }
    }

    function statusApproval(status) {
      const approval = status !== null && typeof status === 'object' ? status.approval : null
      if (approval === null || typeof approval !== 'object') return null
      return { policy: approvalPolicyOf(status) }
    }

    function approvalPolicyOf(status) {
      return status !== null && typeof status === 'object'
        && status.approval !== null && typeof status.approval === 'object'
        && status.approval.policy === 'never' ? 'never' : 'ask'
    }

    function sandboxModeText(mode) {
      switch (mode) {
        case 'workspace-write':
          return '工作区内修改'
        case 'danger-full-access':
          return '完全访问'
        case 'read-only':
          return '只读（无法初始化）'
        default:
          return '未知'
      }
    }

    function undoReasonText(reason) {
      switch (reason) {
        case 'user_content':
          return '里面已有你的规格/变更内容，不提供撤销'
        case 'config_modified':
          return '配置被改过，不提供撤销'
        case 'not_recorded_with_content':
          return '没有初始化回执，且目录里已有内容，不提供撤销'
        case 'not_initialized':
          return '尚未初始化或没有可撤销内容'
        default:
          return '当前目录不提供撤销'
      }
    }

    function tailText(value, limit) {
      const text = String(value).trim()
      return text.length > limit ? text.slice(-limit) : text
    }

    function readAutoMode() {
      try {
        return window.localStorage.getItem(AUTO_KEY) === '1'
      } catch {
        return false
      }
    }

    function writeAutoMode() {
      try {
        window.localStorage.setItem(AUTO_KEY, '1')
      } catch {
        // Storage can be unavailable in hardened browsers; initialization still proceeds.
      }
      autoStore.setAuto(true)
    }

    function clearAutoMode() {
      try {
        window.localStorage.removeItem(AUTO_KEY)
      } catch {
        // Storage can be unavailable in hardened browsers; the toast still updates.
      }
    }

    function merge(...values) {
      return Object.assign({}, ...values.filter(value => value !== null && value !== undefined))
    }

    function apply(ctx) {
      const source = ctx.workspaces.list
      const store = createBootstrapStore(() => source.getSnapshot())

      ctx.effect(() => {
        const sync = () => store.ingest(source.getSnapshot())
        const unsubscribe = source.subscribe(sync)
        sync()
        return () => {
          if (typeof unsubscribe === 'function') unsubscribe()
          store.dispose()
        }
      }, 'openspec-bootstrap: workspace tracking')

      ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
        name: 'conversation.input.right',
        id: 'openspec-bootstrap-init',
        order: 100,
        inject: () => ({ store }),
      }, InitButton))

      ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
        name: 'conversation.input.right',
        id: 'openspec-bootstrap-auto',
        order: 101,
        inject: () => ({ store }),
      }, AutoBadge))

      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'openspec-bootstrap-dialog',
        inject: () => ({ store }),
      }, InitDialog))

      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'openspec-bootstrap-toast',
        inject: () => ({ store }),
      }, BootstrapToast))
    }

    class BootstrapError extends Error {
      constructor(code, message, details) {
        super(message)
        this.name = 'BootstrapError'
        this.code = code
        this.details = details
      }
    }

    exports.apply = apply
    exports.inject = ['slots', 'workspaces']
    return module.exports
  },
})
