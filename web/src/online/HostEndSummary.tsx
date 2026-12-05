// 说书人结束游戏后的“结算”：和玩家结算页看到的一样（玩家评选 MVP、全场表现），再加上这局玩家达成了哪些成就（有几个稀有的），
// 可以存成一张图分享。放在结束游戏后的复盘页里（ai/ReviewView 的 summary）。成就统计和画图的代码用到时才加载
import { lazy, Suspense, useMemo, useState } from 'react'
import { Share2 } from 'lucide-react'
import type { GameSaveData } from '../game/types'
import type { FinalInfo, Winner } from '../net/protocol'
import { useHost } from '../net/host'
import { HostMvp } from './HostMvp'
import { PerfCard } from './PerfCard'
import { seatRoles } from './endGame'
import { ImagePreview } from '../account/ShareStats'
import { Sheet } from '../ui/Sheet'
import { rounded, STChoice } from '../ui/kit'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

const AchievementStats = lazy(() => import('../account/EndStats').then((m) => ({ default: m.AchievementStats })))

export function HostEndSummary({ game }: { game: GameSaveData }) {
  const online = useHost((s) => s.status !== 'off')
  const ended = useHost((s) => s.room?.ended)
  const seats = useHost((s) => s.room?.seats)
  const winner: Winner = game.winner === 'evil' ? 'evil' : 'good'
  const final = useMemo<FinalInfo>(() => ({ winner, results: [], recap: null, game, roles: seatRoles() }), [game, winner])
  const names = useMemo(() => (online ? (seats ?? []).map((s) => (s.taken ? s.name : '')) : []), [online, seats])
  const lists = online ? ended?.achievements : undefined
  const [busy, setBusy] = useState(false)
  const [image, setImage] = useState<Blob | null>(null)

  const share = async () => {
    if (busy) return
    setBusy(true)
    try {
      const { renderEndPoster } = await import('./EndPoster')
      const blob = await renderEndPoster({ playName: game.playName, winner, final, names, mvp: online ? ended?.mvp : undefined, achievements: lists })
      if (blob) setImage(blob)
      else throw new Error('empty')
    } catch {
      showAlert({ title: t('没有画出来'), message: t('请再试一次。'), buttons: [{ label: t('好') }] })
    }
    setBusy(false)
  }

  return (
    <>
      <div style={{ display: 'flex', flexShrink: 0 }}>
        <STChoice selected={false} onClick={() => { void share() }} disabled={busy}>
          <span style={{ ...rounded(16, 800), display: 'flex', alignItems: 'center', gap: 6 }}>
            <Share2 size={16} strokeWidth={2.4} />{busy ? t('正在画…') : t('存图分享')}
          </span>
        </STChoice>
      </div>
      <HostMvp />
      <PerfCard final={final} seat={-1} names={names} />
      {lists?.some((l) => l !== null) ? (
        <Suspense fallback={null}><AchievementStats lists={lists} names={names} /></Suspense>
      ) : null}
      <Sheet open={!!image} onClose={() => setImage(null)} width="min(calc(100vw - 48px), 560px)">
        {image ? <ImagePreview image={image} name={t('{name}结算.png', { name: game.playName || t('说书人') })} title={t('结算图')} shareTitle={t('结算')} onClose={() => setImage(null)} /> : null}
      </Sheet>
    </>
  )
}
