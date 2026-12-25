// 结算页下面的复盘：“时间线”和“AI 复盘”两页，AI 复盘画成长图，可以保存。
// 玩家页游戏结束时（player/PlayerApp 的 EndView）和账号页战绩里点开一局（account/PlayDetail）都用这一个
// 自己不单独滑动：放在能滑的页面里，和上面的输赢、MVP、我的表现一起往下滑（上面东西多了，单独滑会挤得看不见）
import { useEffect, useMemo, useState } from 'react'
import type { FinalInfo, TalkLine } from '../net/protocol'
import { TranscriptView } from './TranscriptView'
import type { GameSaveData } from '../game/types'
import { withTrueRoles } from '../game/rules'
import { rounded, STChoiceRow } from '../ui/kit'
import { ReviewTimeline } from './ReviewTimeline'
import { fetchIcons, iconIsCached, renderRecapPoster } from './RecapPoster'
import { normalizeRecap } from './recapData'
import { recapIconURLs } from './recapSeats'
import { t } from '../i18n'
import { shareFiles } from '../ui/shareFiles'

const saveButton: React.CSSProperties = {
  ...rounded(19, 900), width: '100%', padding: '15px 0', borderRadius: 16, textAlign: 'center',
  background: 'transparent', color: 'var(--ink)', border: '1px solid var(--line)', flexShrink: 0,
}

/**
 * noRecap：没有 AI 复盘时那一页写什么（结算页还在等说书人生成，战绩里的就是没有了）；
 * maker：没有 AI 复盘时放在下面（结算页上玩家用自己的 AI 代替说书人生成，ai/PlayerRecap）
 */
/** talk：录音转的文字（玩家结算页用房间里发来的，战绩里点开的用存下的 final.talk），有才多一个“录音”分页 */
export function FinalReview({ final, noRecap = t('说书人生成 AI 复盘后将在此展示'), maker, talk }: { final: FinalInfo; noRecap?: string; maker?: React.ReactNode; talk?: TalkLine[] }) {
  // 挂着“是酒鬼”的座位显示酒鬼，不显示手上那张牌（结束游戏时算好的 roles）
  const game = useMemo(() => withTrueRoles(final.game as GameSaveData, final.roles), [final])
  const recap = useMemo(() => normalizeRecap(final.recap ?? null), [final])
  const [tab, setTab] = useState<'timeline' | 'recap' | 'talk'>('timeline')
  const lines = talk?.length ? talk : final.talk ?? []
  const [poster, setPoster] = useState<Blob | null>(null)
  const [posterURL, setPosterURL] = useState('')
  const [blocked, setBlocked] = useState(false)

  // AI 复盘到了：画成长图（先用手上有的图标画，再补下载缺的图标重画），并切过去
  useEffect(() => {
    if (!recap) return
    let cancelled = false
    setTab('recap')
    ;(async () => {
      const first = await renderRecapPoster(game, recap, final.names)
      if (cancelled) return
      setPoster(first)
      const missing = recapIconURLs(game).filter((u) => !iconIsCached(u))
      if (!missing.length) return
      await fetchIcons(missing, 8000)
      const again = await renderRecapPoster(game, recap, final.names)
      if (!cancelled && again) setPoster(again)
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [final])
  useEffect(() => {
    if (!poster) { setPosterURL(''); return }
    const url = URL.createObjectURL(poster)
    setPosterURL(url)
    return () => URL.revokeObjectURL(url)
  }, [poster])

  const savePoster = async () => {
    if (!poster) return
    const file = new File([poster], game.playName ? t('{name}-复盘.png', { name: game.playName }) : t('复盘.png'), { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      setBlocked(await shareFiles([file]) === 'blocked')
      return
    }
    const a = document.createElement('a')
    a.href = posterURL
    a.download = file.name
    a.click()
  }

  return (
    <>
      <STChoiceRow<'timeline' | 'recap' | 'talk'> options={[['timeline', t('时间线')], ['recap', t('AI 复盘')], ...(lines.length ? [['talk', lines.some((l) => l.private) ? t('录音') : t('公聊')] as ['talk', string]] : [])]} value={tab} onChange={setTab} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flexShrink: 0 }}>
        {tab === 'timeline' ? <ReviewTimeline game={game} names={final.names} /> : tab === 'talk' ? <TranscriptView lines={lines} note={t('将录制的公聊与私聊每 30 秒自动转写为文字，可能存在识别误差。')} /> : posterURL ? (
          <>
            {final.recapBy ? (
              <div style={{ ...rounded(14, 700), opacity: 0.6, textAlign: 'center' }}>
                {t('由 {seat}号 {name} 用自己的 AI 生成', { seat: final.recapBy.seat + 1, name: final.recapBy.name })}
              </div>
            ) : null}
            <img src={posterURL} alt={t('复盘长图')} style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 12, border: '1px solid var(--line)', flexShrink: 0 }} />
            <button style={saveButton} onClick={() => { void savePoster() }}>{t('保存图片')}</button>
            {blocked ? <div style={{ ...rounded(14, 700), opacity: 0.7, textAlign: 'center' }}>{t('无法调用系统分享，请长按图片保存至相册。')}</div> : null}
          </>
        ) : (
          <>
            <div style={{ ...rounded(15, 600), opacity: 0.6, textAlign: 'center', marginTop: 20, lineHeight: 1.5 }}>
              {recap ? t('正在画复盘图…') : noRecap}
            </div>
            {recap ? null : maker}
          </>
        )}
      </div>
    </>
  )
}
