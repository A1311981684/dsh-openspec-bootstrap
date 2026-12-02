// dsh-openspec-bootstrap — browser half.
//
// Two additive surfaces: a composer-toolbar button for an existing workspace and
// a page-level dialog that reacts to newly created workspaces. All filesystem
// decisions stay on the Host; this file only sends workspace ids.

window.__ModuleLoader__.load({
  id: 'dsh-openspec-bootstrap',
  factory(require) {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { createPortal } = require('react-dom')
    const { useCallback, useEffect, useRef, useState } = React
    const h = React.createElement

    const AUTO_KEY = 'dsh-openspec-bootstrap:auto-init'
    const STATUS_PATH = 'api/openspec-bootstrap/status'
    const INIT_PATH = 'api/openspec-bootstrap/init'
    const TITLE_ID = 'openspec-bootstrap-title'

    const styles = {
      row: {
        display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap',
        padding: '4px 2px', fontSize: '12px', lineHeight: 1.45,
        color: 'var(--dsw-alias-text-secondary, #6b7280)',
      },
      button: {
        font: 'inherit', fontSize: '12px', lineHeight: 1.2, cursor: 'pointer',
        padding: '4px 10px', borderRadius: '6px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        background: 'var(--dsw-alias-bg-layer-2, #f6f7f9)',
        color: 'var(--dsw-alias-text-primary, #111827)',
      },
      primary: {
        borderColor: 'var(--dsw-alias-brand-primary, #2563eb)',
        background: 'var(--dsw-alias-brand-primary, #2563eb)', color: '#fff', fontWeight: 600,
      },
      disabled: { opacity: 0.55, cursor: 'default' },
      toolbar: {
        font: 'inherit', fontSize: '12px', lineHeight: 1.2, cursor: 'pointer',
        padding: '4px 8px', borderRadius: '6px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        background: 'transparent',
        color: 'var(--dsw-alias-text-secondary, #4b5563)',
      },
      errorText: {
        color: '#dc2626', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxWidth: '100%',
      },
      readyText: { color: 'var(--dsw-alias-brand-primary, #2563eb)' },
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
        color: 'var(--dsw-alias-text-primary, #111827)',
        boxShadow: '0 24px 80px rgba(0,0,0,.32)', fontFamily: 'inherit',
      },
      title: { margin: '0 0 12px', fontSize: '16px', fontWeight: 650, lineHeight: 1.35 },
      bodyText: {
        margin: '0 0 12px', fontSize: '13px', lineHeight: 1.6,
        color: 'var(--dsw-alias-text-secondary, #4b5563)',
      },
      pathBlock: {
        display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 10px',
        alignItems: 'baseline', margin: '0 0 14px', fontSize: '12px',
      },
      label: { color: 'var(--dsw-alias-text-secondary, #6b7280)' },
      code: {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '12px', wordBreak: 'break-all', color: 'var(--dsw-alias-text-primary, #111827)',
      },
      warning: {
        margin: '0 0 14px', padding: '8px 10px', borderRadius: '8px', fontSize: '12px',
        lineHeight: 1.5, color: '#b45309',
        background: 'var(--dsw-alias-bg-layer-3, rgba(245, 158, 11, 0.1))',
        border: '1px solid var(--dsw-alias-border-l2, rgba(180, 83, 9, 0.25))',
      },
      errorBox: {
        margin: '0 0 16px', padding: '10px 12px', borderRadius: '8px', fontSize: '12px',
        lineHeight: 1.55, background: 'var(--dsw-alias-bg-layer-2, #fef2f2)',
        border: '1px solid rgba(220, 38, 38, 0.28)',
      },
      actions: { display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap', marginTop: '4px' },
      actionButton: {
        font: 'inherit', fontSize: '13px', lineHeight: 1.2, cursor: 'pointer',
        padding: '7px 13px', borderRadius: '7px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))',
        background: 'var(--dsw-alias-bg-layer-2, #f6f7f9)',
        color: 'var(--dsw-alias-text-primary, #111827)',
      },
      actionPrimary: {
        borderColor: 'var(--dsw-alias-brand-primary, #2563eb)',
        background: 'var(--dsw-alias-brand-primary, #2563eb)', color: '#fff', fontWeight: 600,
      },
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

      useEffect(() => {
        workspaceIdRef.current = workspaceId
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
        fetchStatus(workspaceId, controller.signal).then(value => {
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
      }, [workspaceId, refresh])

      useEffect(() => {
        if (phase !== 'ready') return undefined
        const timer = setTimeout(() => setPhase('hidden'), 1500)
        return () => clearTimeout(timer)
      }, [phase])

      const startInit = useCallback(async () => {
        if (workspaceId === undefined || workspaceId === null) return
        const target = workspaceId
        setError(null)
        setErrorKind('init')
        setPhase('running')
        try {
          const result = await postInit(target)
          if (workspaceIdRef.current !== target) return
          if (result !== null && result.initialized === true) {
            setStatus(result)
            setPhase('ready')
            return
          }
          if (result !== null && typeof result === 'object') setStatus(result)
          setError(new BootstrapError('incomplete', '初始化命令执行完成，但目标目录仍缺少 OpenSpec 配置或 Skills 文件。'))
          setErrorKind('init')
          setPhase('error')
        } catch (cause) {
          if (cause?.name === 'AbortError' || workspaceIdRef.current !== target) return
          setError(cause)
          setErrorKind('init')
          setPhase('error')
        }
      }, [workspaceId])

      if (workspaceId === undefined || workspaceId === null || phase === 'hidden') return null
      if (phase === 'loading') return null
      if (phase === 'error') {
        return h('div', { style: styles.row },
          h('span', { style: styles.errorText }, `${errorKind === 'init' ? '初始化失败' : '检查失败'}：${errorSummary(error)}`),
          h('button', {
            type: 'button',
            style: styles.button,
            onClick: () => {
              if (errorKind === 'status') setRefresh(value => value + 1)
              else void startInit()
            },
          }, '重试'),
        )
      }
      if (phase === 'ready') return h('div', { style: styles.row }, h('span', { style: styles.readyText }, 'OpenSpec 已就绪'))
      if (status === null || status.initialized) return null

      const partial = status.partial === true
      const running = phase === 'running'
      const label = running ? '初始化中…' : partial ? '修复 OpenSpec 初始化' : '初始化 OpenSpec'
      return h('div', { style: styles.row },
        h('button', {
          type: 'button',
          disabled: running,
          style: merge(styles.toolbar, running ? styles.disabled : null),
          onClick: () => { void startInit() },
        }, label),
      )
    }

    function InitDialog(props) {
      const source = props.source
      const sourceRef = useRef(source)
      sourceRef.current = source
      const [active, setActive] = useState(null)
      const activeRef = useRef(null)
      const knownRef = useRef(new Set())
      const baselinedRef = useRef(false)
      const queueRef = useRef([])
      const busyRef = useRef(false)
      const closeResolveRef = useRef(null)
      const mountedRef = useRef(true)
      const primaryRef = useRef(null)

      const updateActive = useCallback(value => {
        activeRef.current = value
        setActive(value)
      }, [])

      const waitClose = useCallback(() => new Promise(resolve => {
        closeResolveRef.current = resolve
      }), [])

      const finishDialog = useCallback(() => {
        const resolve = closeResolveRef.current
        closeResolveRef.current = null
        activeRef.current = null
        setActive(null)
        if (resolve !== null) resolve()
      }, [])

      const dismiss = useCallback(() => {
        const current = activeRef.current
        if (current !== null && current.phase === 'running') return
        finishDialog()
      }, [finishDialog])

      const handleWorkspace = useCallback(async workspaceId => {
        const liveSource = sourceRef.current
        let workspace
        try {
          const snapshot = liveSource?.getSnapshot?.()
          const items = snapshot !== undefined && Array.isArray(snapshot.items) ? snapshot.items : []
          workspace = items.find(item => item.workspaceId === workspaceId)
        } catch {
          workspace = undefined
        }
        if (workspace === undefined || workspace === null) return

        let status
        try {
          status = await fetchStatus(workspaceId)
        } catch (cause) {
          if (cause?.name === 'AbortError' || !mountedRef.current) return
          updateActive({
            workspaceId, workspacePath: workspace.path, targetPath: workspace.path,
            partial: false, phase: 'error', error: cause, errorKind: 'status',
          })
          await waitClose()
          return
        }
        if (!mountedRef.current || status.initialized) return

        const base = {
          workspaceId,
          workspacePath: status.workspacePath || workspace.path,
          targetPath: status.targetPath || workspace.path,
          partial: status.partial === true,
          status,
        }

        if (readAutoMode()) {
          try {
            const result = await postInit(workspaceId)
            if (result !== null && result.initialized === true) return
            if (!mountedRef.current) return
            updateActive({ ...base, phase: 'error', errorKind: 'init', error: new BootstrapError('incomplete', '初始化命令执行完成，但目标目录仍缺少 OpenSpec 配置或 Skills 文件。') })
            await waitClose()
            return
          } catch (cause) {
            if (cause?.name === 'AbortError' || !mountedRef.current) return
            updateActive({ ...base, phase: 'error', error: cause, errorKind: 'init' })
            await waitClose()
            return
          }
        }

        updateActive({ ...base, phase: base.partial ? 'repair' : 'ask' })
        await waitClose()
      }, [updateActive, waitClose])

      const pump = useCallback(async () => {
        if (busyRef.current) return
        busyRef.current = true
        try {
          while (mountedRef.current) {
            const workspaceId = queueRef.current.shift()
            if (workspaceId === undefined) break
            await handleWorkspace(workspaceId)
          }
        } finally {
          busyRef.current = false
          if (mountedRef.current && queueRef.current.length > 0) void pump()
        }
      }, [handleWorkspace])

      const enqueue = useCallback(workspaceId => {
        if (typeof workspaceId !== 'string' || workspaceId.length === 0) return
        if (queueRef.current.includes(workspaceId)) return
        queueRef.current.push(workspaceId)
        void pump()
      }, [pump])

      useEffect(() => {
        if (source === undefined || source === null) return undefined
        let disposed = false
        const applySnapshot = snapshot => {
          if (disposed || snapshot === undefined || snapshot === null || snapshot.phase !== 'ready') return
          const items = Array.isArray(snapshot.items) ? snapshot.items : []
          if (!baselinedRef.current) {
            baselinedRef.current = true
            for (const item of items) knownRef.current.add(item.workspaceId)
            return
          }
          for (const item of items) {
            if (knownRef.current.has(item.workspaceId)) continue
            knownRef.current.add(item.workspaceId)
            enqueue(item.workspaceId)
          }
        }
        applySnapshot(source.getSnapshot())
        const unsubscribe = source.subscribe(() => applySnapshot(source.getSnapshot()))
        return () => {
          disposed = true
          if (typeof unsubscribe === 'function') unsubscribe()
        }
      }, [source, enqueue])

      useEffect(() => {
        mountedRef.current = true
        return () => {
          mountedRef.current = false
          const resolve = closeResolveRef.current
          closeResolveRef.current = null
          if (resolve !== null) resolve()
        }
      }, [])

      useEffect(() => {
        if (active === null) return undefined
        const onKey = event => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          dismiss()
        }
        document.addEventListener('keydown', onKey, true)
        return () => document.removeEventListener('keydown', onKey, true)
      }, [active, dismiss])

      useEffect(() => {
        if (active === null || active.phase === 'running') return undefined
        const timer = setTimeout(() => {
          if (primaryRef.current !== null) primaryRef.current.focus()
        }, 0)
        return () => clearTimeout(timer)
      }, [active])

      const retry = useCallback(() => {
        const current = activeRef.current
        if (current === null || current.phase === 'running') return
        queueRef.current.unshift(current.workspaceId)
        finishDialog()
      }, [finishDialog])

      const runInit = useCallback(async enableAuto => {
        const current = activeRef.current
        if (current === null || current.phase === 'running') return
        if (enableAuto) writeAutoMode()
        updateActive({ ...current, phase: 'running', error: null, errorKind: null })
        try {
          const result = await postInit(current.workspaceId)
          if (!mountedRef.current) return
          if (result !== null && result.initialized === true) {
            finishDialog()
            return
          }
          const latest = activeRef.current
          if (latest === null) return
          updateActive({ ...latest, phase: 'error', errorKind: 'init', error: new BootstrapError('incomplete', '初始化命令执行完成，但目标目录仍缺少 OpenSpec 配置或 Skills 文件。') })
        } catch (cause) {
          if (cause?.name === 'AbortError' || !mountedRef.current) return
          const latest = activeRef.current
          if (latest === null) return
          updateActive({ ...latest, phase: 'error', error: cause, errorKind: 'init' })
        }
      }, [finishDialog, updateActive])

      if (active === null) return null

      const running = active.phase === 'running'
      const isError = active.phase === 'error'
      const partial = active.partial === true
      const title = isError
        ? active.errorKind === 'status' ? '无法检查 OpenSpec 状态' : 'OpenSpec 初始化失败'
        : partial ? '修复 OpenSpec 初始化？' : '给这个工作区初始化 OpenSpec？'

      const content = isError
        ? h('div', { style: styles.errorBox },
          h('div', { style: styles.errorText }, errorSummary(active.error)),
          h('div', { style: { marginTop: '6px', color: 'var(--dsw-alias-text-secondary, #6b7280)', fontSize: '11px' } },
            active.workspacePath))
        : h(React.Fragment, null,
          h('p', { style: styles.bodyText }, partial
            ? '检测到 OpenSpec 文件不完整，是否修复初始化并补齐缺失文件？'
            : '将在目标目录执行 openspec init --tools dsh，生成 OpenSpec 配置与 DSH Agent Skills。'),
          h('div', { style: styles.pathBlock },
            h('span', { style: styles.label }, '工作区'),
            h('code', { style: styles.code }, active.workspacePath),
            active.targetPath !== active.workspacePath
              ? h(React.Fragment, null,
                h('span', { style: styles.label }, '目标仓库根'),
                h('code', { style: styles.code }, active.targetPath))
              : null),
          active.status !== undefined && active.status !== null && active.status.binary !== undefined
            && active.status.binary !== null && active.status.binary.ok === false
            ? h('div', { style: styles.warning },
              '未找到可用的 OpenSpec 2.x。请检查插件配置 openspecPath、PATH 或 ~/.local/bin/openspec；点击初始化会显示具体错误。')
            : null)

      const actions = isError
        ? [
          h('button', {
            key: 'retry', ref: primaryRef, type: 'button', style: merge(styles.actionButton, styles.actionPrimary),
            onClick: retry,
          }, '重试'),
          h('button', {
            key: 'close', type: 'button', style: styles.actionButton, onClick: dismiss,
          }, '关闭'),
        ]
        : [
          h('button', {
            key: 'init', ref: primaryRef, type: 'button', disabled: running,
            style: merge(styles.actionButton, styles.actionPrimary, running ? styles.disabled : null),
            onClick: () => { void runInit(false) },
          }, running ? '初始化中…' : partial ? '修复' : '初始化'),
          h('button', {
            key: 'later', type: 'button', disabled: running, style: merge(styles.actionButton, running ? styles.disabled : null),
            onClick: dismiss,
          }, '暂不'),
          h('button', {
            key: 'auto', type: 'button', disabled: running, style: merge(styles.actionButton, running ? styles.disabled : null),
            onClick: () => { void runInit(true) },
          }, partial ? '修复并以后都自动' : '初始化并以后都自动'),
        ]

      const overlay = h('div', {
        style: styles.backdrop,
        onMouseDown: event => {
          if (event.target === event.currentTarget) dismiss()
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

    function fetchStatus(workspaceId, signal) {
      return requestJson(`${STATUS_PATH}?workspaceId=${encodeURIComponent(workspaceId)}`, signal === undefined ? {} : { signal })
    }

    function postInit(workspaceId, signal) {
      const options = {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceId }),
      }
      if (signal !== undefined) options.signal = signal
      return requestJson(INIT_PATH, options)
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
    }

    function merge(...values) {
      return Object.assign({}, ...values.filter(value => value !== null && value !== undefined))
    }

    function apply(ctx) {
      ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
        name: 'conversation.input.right',
        id: 'openspec-bootstrap-init',
        order: 100,
      }, InitButton))

      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'openspec-bootstrap-dialog',
        inject: () => ({ source: ctx.workspaces.list }),
      }, InitDialog))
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
