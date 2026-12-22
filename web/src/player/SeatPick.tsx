// 玩家点座位多选（申请拉群、录私聊时选和几号聊）：除了自己每个座位一块；录私聊时前面多一块“说书人”
import { talkWho } from '../game/talkWho'
import { t } from '../i18n'
import { usePlayer } from '../net/player'
import { SeatGrid } from '../ui/SeatGrid'

export function SeatPick({ picked, onChange, min, storyteller = false }: { picked: number[]; onChange: (picked: number[]) => void; min?: number; storyteller?: boolean }) {
  const seat = usePlayer((s) => s.seat)
  const seats = usePlayer((s) => s.room?.seats) ?? []
  const tiles = seats.map((x, i) => ({ id: i, label: talkWho(i), sub: x.name || t('还没人坐'), dim: !x.name })).filter((x) => x.id !== seat)
  return <SeatGrid tiles={storyteller ? [{ id: -1, label: talkWho(-1) }, ...tiles] : tiles} picked={picked} onChange={onChange} min={min} />
}
