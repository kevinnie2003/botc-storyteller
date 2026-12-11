// AI 生成放在模块里跑，不跟着面板走：关掉面板、去看魔典或别的页面，照样在生成，再打开接着看进度和结果；
// 面板关着时生成完了，屏幕顶上弹一条通知。
// 页面切到后台时，系统（iPhone 尤其）可能掐断连接，网页没办法让它在后台一直连着；
// 断了就等回到前台自动重新生成一次（之前那次已经没了，只能重来）。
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

export const aiJobBusy = (name: string) => !!useJobs.getState()[name]?.busy

const patch = (name: string, key: string, p: Partial<AIJob>) => useJobs.setState((s) => {
  const j = s[name]
  return j && j.key === key ? { [name]: { ...j, ...p } } : {}
})

/** 改结果（比如勾掉 AI 建议的某个标记） */
export function setAIJobResult<T>(name: string, key: string, update: (r: T) => T) {
  const j = useJobs.getState()[name]
  if (j && j.key === key && j.result !== undefined) patch(name, key, { result: update(j.result as T) })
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
 * 跑一个 AI 任务：同名的正在跑就不再开。title 用在通知上（“AI 配版好了”）；open 是通知上“查看”按钮要做的事，没有就不放按钮。
 * 返回结果（出错、被跳过是 undefined）
 */
export async function runAIJob<T>(name: string, key: string, opts: { title: string; open?: () => void }, work: (io: AIJobIO) => Promise<T>): Promise<T | undefined> {
  if (aiJobBusy(name)) return undefined
  useJobs.setState({ [name]: { key, busy: true, startedAt: Date.now(), progress: t('正在思考…'), streaming: '', error: '' } })
  const io: AIJobIO = {
    progress: (text) => patch(name, key, { progress: text }),
    streaming: (text) => patch(name, key, { streaming: text }),
  }
  let result: T | undefined
  let error = ''
  for (let attempt = 0; ; attempt++) {
    // 生成期间切到过后台：连接断了算被掐断，回来重来一次
    let hidden = document.visibilityState === 'hidden'
    const onHide = () => { if (document.visibilityState === 'hidden') hidden = true }
    document.addEventListener('visibilitychange', onHide)
    try {
      result = await work(io)
      error = ''
      break
    } catch (e) {
      // 自己取消的：当没跑过，不弹通知
      if (e instanceof DOMException && e.name === 'AbortError') {
        useJobs.setState({ [name]: undefined })
        return undefined
      }
      error = aiErrorText(e)
      if (!hidden || !wasCut(e) || attempt >= 1) break
    } finally {
      document.removeEventListener('visibilitychange', onHide)
    }
    await untilVisible()
    patch(name, key, { startedAt: Date.now(), progress: t('切到后台时连接断了，正在重新生成…'), streaming: '' })
  }
  patch(name, key, { busy: false, streaming: '', error, ...(result !== undefined ? { result } : {}) })
  if (!(watching.get(name) ?? 0)) {
    showToast({
      id: `ai-${name}-${Date.now()}`, group: `ai-${name}`,
      title: error ? t('{title}没有生成出来', { title: opts.title }) : t('{title}好了', { title: opts.title }),
      ...(error ? { message: error } : {}),
      ...(opts.open ? { onReply: opts.open, replyLabel: t('查看') } : {}),
    })
  }
  return result
}
