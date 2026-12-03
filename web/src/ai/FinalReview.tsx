// 结算页下面的复盘：“时间线”和“AI 复盘”两页，AI 复盘画成长图，可以保存。
// 玩家页游戏结束时（player/PlayerApp 的 EndView）和账号页战绩里点开一局（account/PlayDetail）都用这一个
import { useEffect, useMemo, useState } from 'react'
import type { FinalInfo } from '../net/protocol'
import type { GameSaveData } from '../game/types'
import { rounded, STChoiceRow } from '../ui/kit'
import { ReviewTimeline } from './ReviewTimeline'
import { fetchIcons, iconIsCached, normalizeRecap, renderRecapPoster } from './RecapPoster'
import { t } from '../i18n'

const saveButton: React.CSSProperties = {
  ...rounded(19, 900), width: '100%', padding: '15px 0', borderRadius: 16, textAlign: 'center',
  background: 'transparent', color: 'var(--ink)', border: '3px solid var(--ink)', flexShrink: 0,
}

/** noRecap：没有 AI 复盘时那一页写什么（结算页还在等说书人生成，战绩里的就是没有了） */
export function FinalReview({ final, noRecap = t('说书人生成 AI 复盘后会显示在这里') }: { final: FinalInfo; noRecap?: string }) {
  const game = final.game as GameSaveData
  const recap = useMemo(() => normalizeRecap(final.recap ?? null), [final])
  const [tab, setTab] = useState<'timeline' | 'recap'>('timeline')
  const [poster, setPoster] = useState<Blob | null>(null)
  const [posterURL, setPosterURL] = useState('')

  // AI 复盘到了：画成长图（先用手上有的图标画，再补下载缺的图标重画），并切过去
  useEffect(() => {
    if (!recap) return
    let cancelled = false
    setTab('recap')
    ;(async () => {
      const first = await renderRecapPoster(game, recap)
      if (cancelled) return
      setPoster(first)
      const missing = [...new Set(game.playersAssignedCharacters.map((c) => c.imageURL).filter((u) => u && !iconIsCached(u)))]
      if (!missing.length) return
      await fetchIcons(missing, 8000)
      const again = await renderRecapPoster(game, recap)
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
      try { await navigator.share({ files: [file] }) } catch { /* 取消了 */ }
      return
    }
    const a = document.createElement('a')
    a.href = posterURL
    a.download = file.name
    a.click()
  }

  return (
    <>
      <STChoiceRow<'timeline' | 'recap'> options={[['timeline', t('时间线')], ['recap', t('AI 复盘')]]} value={tab} onChange={setTab} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 8 }}>
        {tab === 'timeline' ? <ReviewTimeline game={game} /> : posterURL ? (
          <>
            <img src={posterURL} alt={t('复盘长图')} style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 12, border: '2px solid var(--ink)', flexShrink: 0 }} />
            <button style={saveButton} onClick={() => { void savePoster() }}>{t('保存图片')}</button>
          </>
        ) : (
          <div style={{ ...rounded(15, 600), opacity: 0.6, textAlign: 'center', marginTop: 20, lineHeight: 1.5 }}>
            {recap ? t('正在画复盘图…') : noRecap}
          </div>
        )}
      </div>
    </>
  )
}
