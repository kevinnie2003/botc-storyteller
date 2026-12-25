// 魔典里不在小镇时：刚打开的，取出主网站、剧本工坊选好的剧本开局，或者打开新手教程；离开了小镇的，存好就回主网站（魔典没有自己的首页）
import { useEffect } from 'react'
import { hasHandoff, takeHandoff } from '../game/handoff'
import { archiveLoad } from '../game/persistence'
import { shrinkIcons } from '../game/shrinkIcons'
import { useNav, wantsTutorial } from '../nav'
import { HOME } from '../site'
import { openTutorial } from '../tutorial'
import { showAlert } from '../ui/Alert'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

/** 正在取剧本、读教程：开发时 StrictMode 会跑两遍，第二遍别当成没事可做就走了 */
let entering = false

async function enter() {
  if (hasHandoff()) {
    const items = await takeHandoff()
    if (!items) return
    // 剧本里嵌着大图的先缩小（几张图不到一秒）
    useNav.setState({ playJSON: await shrinkIcons(items), loadLast: false, viewNumber: 1 })
    return
  }
  const mode = wantsTutorial()
  if (mode === null) return
  // 从网址里去掉，看完教程、刷新后不再打开
  history.replaceState(history.state, '', location.pathname)
  try { await openTutorial(mode === 'phone' ? 'phone' : 'hold') } catch {
    await new Promise<void>((done) => showAlert({ title: t('无法打开新手教程'), message: t('读取演示剧本失败，请检查网络后重试。'), buttons: [{ label: t('好'), action: done }] }))
  }
}

const leave = async () => {
  entering = true
  await enter()
  entering = false
  const inTown = () => useNav.getState().viewNumber === 1 || useNav.getState().stay
  if (inTown()) return
  // 离开小镇时的最后一次存档还在写：同一个库里读一下，读到时前面的就写完了
  await archiveLoad('').catch(() => null)
  if (!inTown()) location.replace(HOME)
}

export function LeaveTown() {
  const stay = useNav((s) => s.stay)
  useEffect(() => {
    // ?stay：回归流程、拍图的脚本停在这里，自己开局
    if (!stay && !entering && !new URLSearchParams(location.search).has('stay')) void leave()
  }, [stay])
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--mainbg)' }}>
      <span style={{ ...rounded(15, 700), color: 'var(--muted)', animation: 'st-late .2s .6s both' }}>{t('正在读取…')}</span>
      <style>{'@keyframes st-late { from { opacity: 0 } to { opacity: 1 } }'}</style>
    </div>
  )
}
