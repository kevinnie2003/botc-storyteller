// AI 生成放在模块里跑，不跟着面板走：关掉面板、去看魔典或别的页面，照样在生成，再打开接着看进度和结果；
// 面板关着时生成完了，屏幕顶上弹一条通知。
// 页面切到后台时，系统（iPhone 尤其）可能掐断连接，网页没办法让它在后台一直连着；
// 断了就等回到前台自动重新生成一次（之前那次已经没了，只能重来）。
// 正在生成的能停掉（cancelAIJob）；停掉、没生成出来时，上一次的结果还在。
import { useEffect } from 'react'
import { create } from 'zustand'
import { AIError, aiErrorText } from './client'
import { showToast } from '../ui/Toasts'
import { t } from '../i18n'

export interface AIJob<T = unknown> {
  /** 这个任务是给哪一局、哪个剧本生成的：换了就不显示上一个的进度和结果 */
  key: string
  busy: boolean
  startedAt: number
  progress: string
  /** 流式输出到一半的文字（AI 说书用） */
  streaming: string
  error: string
  result?: T
}

const useJobs = create<Record<string, AIJob | undefined>>(() => ({}))
/** 哪些任务的面板正开着（开着就不弹通知） */
const watching = new Map<string, number>()

/** 面板里读这个任务（key 对不上就当没有）；面板开着时生成完不弹通知 */
export function useAIJob<T>(name: string, key: string): AIJob<T> | undefined {
  useEffect(() => {
    watching.set(name, (watching.get(name) ?? 0) + 1)
    return () => { watching.set(name, (watching.get(name) ?? 1) - 1) }
  }, [name])
  return useJobs((s) => {
    const j = s[name]
    return j && j.key === key ? (j as AIJob<T>) : undefined
  })
}

/** 小镇上的按钮用：只看在不在生成，不算面板开着，生成完照样弹通知 */
export const useAIJobBusy = (name: string) => useJobs((s) => !!s[name]?.busy)
export const aiJobBusy = (name: string) => !!useJobs.getState()[name]?.busy
export const aiJobError = (name: string) => useJobs.getState()[name]?.error ?? ''

const patch = (name: string, key: string, p: Partial<AIJob>) => useJobs.setState((s) => {
  const j = s[name]
  return j && j.key === key ? { [name]: { ...j, ...p } } : {}
})

/** 改结果（比如勾掉 AI 建议的某个标记） */
export function setAIJobResult<T>(name: string, key: string, update: (r: T) => T) {
  const j = useJobs.getState()[name]
  if (j && j.key === key && j.result !== undefined) patch(name, key, { result: update(j.result as T) })
}

/** 正在跑的那一次：怎么停、停了以后回到什么样子 */
const running = new Map<string, { controller: AbortController; before: AIJob | undefined }>()

/** 停掉正在生成的：不等手上的请求，马上回到生成之前的样子（有上一次的结果就还显示它） */
export function cancelAIJob(name: string) {
  const run = running.get(name)
  if (!run) return
  running.delete(name)
  useJobs.setState({ [name]: run.before })
  run.controller.abort()
}

/** 清掉结果（用过了、换了内容） */
export function clearAIJob(name: string) {
  if (!aiJobBusy(name)) useJobs.setState({ [name]: undefined })
}

/** 只改出错文字（生成前的检查没过这类，不用发请求） */
export function setAIJobError(name: string, key: string, error: string) {
  if (aiJobBusy(name)) return
  useJobs.setState({ [name]: { key, busy: false, startedAt: 0, progress: '', streaming: '', error } })
}

export interface AIJobIO {
  progress: (text: string) => void
  streaming: (text: string) => void
  /** 停掉时中断，发请求时带上，AI 那边也跟着停 */
  signal: AbortSignal
}

/** 连接是不是被掐断的（不是没配置、被拒绝、格式不对这些） */
const wasCut = (e: unknown) => !(e instanceof AIError) || e.kind === 'network' || e.kind === 'empty' || e.kind === 'truncated'

const untilVisible = () => new Promise<void>((resolve) => {
  if (document.visibilityState === 'visible') return resolve()
  const on = () => {
    if (document.visibilityState !== 'visible') return
    document.removeEventListener('visibilitychange', on)
    resolve()
  }
  document.addEventListener('visibilitychange', on)
})

/**
 * 跑一个 AI 任务：同一个任务（name 和 key 都一样）正在跑就不再开；key 不一样的（加了人重新配版、换了一局）停掉旧的再开，
 * 旧的结果已经用不上，面板上也看不到它。title 用在通知上（“AI 配版好了”）；open 是通知上“查看”按钮要做的事，没有就不放按钮。
 * 返回结果（出错、被跳过是 undefined）
 */
export async function runAIJob<T>(name: string, key: string, opts: { title: string; open?: () => void; /** 自动跑的：做完、出错都不弹通知，自己在界面上写 */ quiet?: boolean }, work: (io: AIJobIO) => Promise<T>): Promise<T | undefined> {
  if (aiJobBusy(name)) {
    if (useJobs.getState()[name]?.key === key) return undefined
    cancelAIJob(name)
  }
  const controller = new AbortController(), { signal } = controller
  const last = useJobs.getState()[name]
  // 上一次的结果：这次没成、停掉了就还用它（上一次出错的文字不留）
  const before = last?.key === key && last.result !== undefined ? { ...last, error: '' } : undefined
  running.set(name, { controller, before })
  const cancelled = new Promise<never>((_, no) => signal.addEventListener('abort', () => no(new DOMException('', 'AbortError'))))
  cancelled.catch(() => {})
  useJobs.setState({ [name]: { key, busy: true, startedAt: Date.now(), progress: t('正在思考…'), streaming: '', error: '' } })
  const io: AIJobIO = {
    progress: (text) => { if (!signal.aborted) patch(name, key, { progress: text }) },
    streaming: (text) => { if (!signal.aborted) patch(name, key, { streaming: text }) },
    signal,
  }
  let result: T | undefined
  let error = ''
  for (let attempt = 0; ; attempt++) {
    // 生成期间切到过后台：连接断了算被掐断，回来重来一次
    let hidden = document.visibilityState === 'hidden'
    const onHide = () => { if (document.visibilityState === 'hidden') hidden = true }
    document.addEventListener('visibilitychange', onHide)
    try {
      result = await Promise.race([work(io), cancelled])
      error = ''
      break
    } catch (e) {
      // 自己停掉的：cancelAIJob 已经收拾好了，不弹通知
      if (signal.aborted) return undefined
      error = aiErrorText(e)
      if (!hidden || !wasCut(e) || attempt >= 1) break
    } finally {
      document.removeEventListener('visibilitychange', onHide)
    }
    await untilVisible()
    if (signal.aborted) return undefined
    patch(name, key, { startedAt: Date.now(), progress: t('切回后台导致连接中断，正在重新生成…'), streaming: '' })
  }
  if (signal.aborted) return undefined
  running.delete(name)
  patch(name, key, { busy: false, streaming: '', error, result: result ?? before?.result })
  if (!opts.quiet && !(watching.get(name) ?? 0)) {
    showToast({
      id: `ai-${name}-${Date.now()}`, group: `ai-${name}`,
      title: error ? t('{title}失败', { title: opts.title }) : t('{title}已完成', { title: opts.title }),
      ...(error ? { message: error } : {}),
      ...(opts.open ? { onReply: opts.open, replyLabel: t('查看') } : {}),
    })
  }
  return result
}
