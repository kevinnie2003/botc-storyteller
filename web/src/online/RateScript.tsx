// 结算页上给这局的剧本打分：剧本库里有这份、登录了才显示，说书人和玩家都用它。之后在剧本库的剧本详情页也能改
import { useEffect, useRef, useState } from 'react'
import { useAccount } from '../net/account'
import { fetchMyLibrary, findScript, rateScript } from '../net/library'
import type { ScriptRating } from '../game/scriptLibrary'
import { rounded } from '../ui/kit'
import { showAlert } from '../ui/Alert'
import { Stars } from '../ui/Stars'
import { t } from '../i18n'

export function RateScript({ characters }: { characters: unknown[] }) {
  const user = useAccount((s) => s.user?.id)
  const [script, setScript] = useState<{ id: string; stars: number } | null>(null)
  const [rating, setRating] = useState<ScriptRating | null>(null)
  const last = useRef(0)
  useEffect(() => {
    if (!user || !characters.length) return
    let alive = true
    void (async () => {
      try {
        const id = await findScript(characters)
        const stars = id ? (await fetchMyLibrary()).ratings[id] ?? 0 : 0
        if (alive) setScript(id ? { id, stars } : null)
      } catch { /* 断网了就不显示 */ }
    })()
    return () => { alive = false }
  }, [user, characters])
  if (!script || !user) return null

  const pick = async (stars: number) => {
    const before = script, turn = ++last.current
    setScript({ ...script, stars })
    try {
      const r = await rateScript(script.id, stars)
      if (turn === last.current) setRating(r.rating)
    } catch (e) {
      if (turn !== last.current) return
      setScript(before)
      showAlert({ title: t('评分失败'), message: (e as Error).message, buttons: [{ label: t('好') }] })
    }
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 14, borderRadius: 18, border: '1px solid var(--line)', background: 'var(--paper)', flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ ...rounded(18, 900), flex: 1 }}>{t('给剧本评分')}</span>
        <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>
          {rating && script.stars ? t('{avg} 分，{n} 人评', { avg: rating.avg.toFixed(1), n: rating.n }) : t('可随时修改')}
        </span>
      </div>
      <div style={{ alignSelf: 'center' }}><Stars value={script.stars} onPick={(n) => { void pick(n) }} size={32} gap={9} /></div>
    </div>
  )
}
