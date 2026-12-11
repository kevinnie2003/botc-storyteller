// 剧本的封面：和 logo 一样的夜空，几个月亮里是这份剧本的恶魔。天空的颜色按用了哪一套角色
import { useMemo, useState } from 'react'
import { scriptSet, type ScriptSet } from '../game/librarySets'
import { EMBEDDED, type LibraryEntry } from '../game/scriptLibrary'
import { libraryIcon } from '../net/library'
import { iconThumb } from '../ui/iconThumb'
import { rounded } from '../ui/kit'

const SKY: Record<ScriptSet, [string, string, string]> = {
  official: ['#1c2048', '#54487c', '#c98a86'],
  lanterns: ['#2b1c10', '#85531f', '#f0b84e'],
  storm: ['#0d2436', '#2f5f7c', '#a9cfd6'],
  stars: ['#22114a', '#73338c', '#ec83a0'],
  odyssey: ['#06303a', '#12808a', '#f0c98a'],
  cluster: ['#17171c', '#55535f', '#ecd98c'],
  partial: ['#0f2a26', '#2c6150', '#a9b765'],
  custom: ['#250a14', '#7a1f2b', '#d8624a'],
}
/** 封面的天空；剧本库里选角色那一排前面的小圆点也用它 */
export const sky = (set: ScriptSet) => { const [a, b, c] = SKY[set]; return `linear-gradient(180deg, ${a} 0%, ${b} 62%, ${c} 115%)` }

function Moon({ name, url, size, first }: { name: string; url: string; size: number; first: boolean }) {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>(url ? 'loading' : 'failed')
  const [src, setSrc] = useState(iconThumb(url))
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, marginLeft: first ? 0 : -size * 0.12, position: 'relative',
      background: 'radial-gradient(circle at 42% 38%, #fff6d8, #f0dca6)', boxShadow: '0 0 0 1.5px rgba(30,18,30,.45), 0 0 14px rgba(255,236,180,.35)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {/* 没有图标（或者加载不出来）的写恶魔名字第一个字 */}
      {state === 'failed' ? <span style={{ ...rounded(size * 0.42, 900), color: '#8f1701' }}>{[...name][0] ?? ''}</span> : (
        <img
          src={src} alt="" draggable={false} loading="lazy" referrerPolicy="no-referrer" onLoad={() => setState('ok')} onError={() => { if (src !== url) setSrc(url); else setState('failed') }}
          style={{ width: '92%', height: '92%', objectFit: 'contain', opacity: state === 'ok' ? 1 : 0, transition: 'opacity .2s', pointerEvents: 'none' }}
        />
      )}
    </div>
  )
}

/** 封面上的画。big 是点开以后页面顶上那张，compact 是手机上一行三份的小封面 */
export function LibraryCover({ entry, big = false, compact = false, children, style }: {
  entry: Pick<LibraryEntry, 'id' | 'at' | 'roles' | 'counts' | 'demonIcons'>
  big?: boolean
  compact?: boolean
  children?: React.ReactNode
  style?: React.CSSProperties
}) {
  const set = useMemo(() => scriptSet(entry.roles), [entry.roles])
  const demons = entry.counts[3] ? entry.roles.slice(-entry.counts[3]).slice(0, 4) : []
  const size = (big ? [104, 92, 84, 72] : compact ? [42, 38, 32, 26] : [50, 46, 40, 34])[Math.max(0, demons.length - 1)]
  return (
    <div style={{ background: sky(set), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', ...style }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {demons.map((name, i) => <Moon key={`${name}${i}`} name={name} url={entry.demonIcons[i] === EMBEDDED ? libraryIcon(entry.id, i, entry.at) : entry.demonIcons[i] ?? ''} size={size} first={i === 0} />)}
      </div>
      {children}
    </div>
  )
}
