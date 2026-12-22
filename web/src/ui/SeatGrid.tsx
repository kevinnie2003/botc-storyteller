// 点座位多选的一块块（玩家申请拉群、录私聊，说书人录私聊时选和几号）：写几号和昵称
import { rounded } from './kit'

export interface SeatTile { id: number; label: string; sub?: string; dim?: boolean }

/** min：一块最窄多少，放在弹框里时小一点 */
export function SeatGrid({ tiles, picked, onChange, min = 96 }: { tiles: SeatTile[]; picked: number[]; onChange: (picked: number[]) => void; min?: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`, gap: 8, alignContent: 'start' }}>
      {tiles.map(({ id, label, sub, dim }) => {
        const on = picked.includes(id)
        return (
          <button key={id} aria-pressed={on} onClick={() => onChange(on ? picked.filter((n) => n !== id) : [...picked, id].sort((a, b) => a - b))} style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, padding: min < 96 ? '7px 4px' : '10px 6px', borderRadius: 14, border: '1px solid var(--line)',
            background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)', minWidth: 0,
          }}>
            <span style={rounded(min < 96 ? 16 : 18, 900)}>{label}</span>
            {sub ? <span style={{ ...rounded(min < 96 ? 12 : 13, 700), opacity: dim ? 0.5 : 0.85, maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</span> : null}
          </button>
        )
      })}
    </div>
  )
}
