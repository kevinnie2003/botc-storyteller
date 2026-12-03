// 说书人这边的玩家评选 MVP：看几个人投了，可以提前公布；公布后看结果。放在结束游戏后的复盘页和联机面板里
import { revealMvp, useHost } from '../net/host'
import { seatRoles } from './endGame'
import { MvpCard } from './MvpCard'

export function HostMvp() {
  const status = useHost((s) => s.status)
  const ended = useHost((s) => s.room?.ended)
  const seats = useHost((s) => s.room?.seats)
  if (status === 'off' || !ended?.mvp || (!ended.mvp.total && !ended.mvp.winners)) return null
  const roles = seatRoles()
  return (
    <MvpCard
      mvp={ended.mvp}
      seats={(seats ?? []).map((s, i) => ({ nick: s.taken ? s.name : '', role: roles[i] }))}
      onReveal={ended.mvp.winners ? undefined : revealMvp}
    />
  )
}
