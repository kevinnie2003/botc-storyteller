// 第一次用 AI 功能前问一次同意（苹果审核 5.1.2：个人数据发给第三方 AI 前要讲清楚发给谁、拿到明确同意；网页版也一样问，2026-12-20 用户定的）。
// 同意了记在本机（localStorage 的 AIConsent），换设备、清了数据再问一次。生成都走 jobs.ts 的 runAIJob，玩家代替生成复盘走 PlayerRecap，两处在开始前问
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

const KEY = 'AIConsent'

export function aiConsented(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

let asking: Promise<boolean> | null = null

/** 同意过直接 true；没同意过弹说明，点“同意”才 true（点外面、“不同意”是 false，下次还问） */
export function ensureAIConsent(): Promise<boolean> {
  if (aiConsented()) return Promise.resolve(true)
  asking ??= new Promise<boolean>((resolve) => {
    showAlert({
      title: t('使用 AI 前请先看一下'),
      message: t('AI 功能会把需要的内容从这台设备直接发给你在 AI 设置里选的服务商（Anthropic、OpenAI，或你填的其他地址），用的是你自己的 Key，不经过三叉戟的服务器。按功能不同，发出去的可能有：剧本和魔典、这一局的记录、玩家昵称、私信和群聊、录下的公聊文字、你选的图片。服务商怎么处理这些内容，以它自己的隐私政策为准。'),
      buttons: [
        { label: t('不同意'), role: 'cancel', action: () => resolve(false) },
        { label: t('同意'), action: () => { try { localStorage.setItem(KEY, '1') } catch { /* 存不了就下次再问 */ } resolve(true) } },
      ],
    })
  }).finally(() => { asking = null })
  return asking
}
