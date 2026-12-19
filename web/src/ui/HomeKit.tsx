// 两个首页（说书人开始页、玩家页的进房间页）共用的样子：顶上图标和名字，下面一块一块的卡片（2026-12-19 改版）
import { SFIcon } from './SFIcon'
import { rounded } from './kit'

export const safeTop = 'max(14px, env(safe-area-inset-top))'
export const safeBottom = 'max(16px, env(safe-area-inset-bottom))'

/** 整页：一列居中，内容多了整页滑 */
/** wide：大屏（iPad、电脑）放宽，内容分两栏 */
export function HomePage({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="scroll-hidden" style={{
      position: 'fixed', inset: 0, overflowY: 'auto', background: 'var(--mainbg)', color: 'var(--ink)',
      paddingTop: wide ? `calc(${safeTop} + 24px)` : safeTop, paddingBottom: safeBottom, paddingLeft: wide ? 32 : 18, paddingRight: wide ? 32 : 18,
    }}>
      <div style={{ maxWidth: wide ? 980 : 460, minHeight: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: wide ? 18 : 14 }}>
        {children}
      </div>
    </div>
  )
}

/** 顶上一行：彩色图标、名字，右边放账号 */
export function HomeHeader({ title, player = false, right }: { title: string; player?: boolean; right?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '6px 2px 2px', flexShrink: 0 }}>
      <img
        src={`${import.meta.env.BASE_URL}${player ? 'online/' : ''}icon-192.png`} alt="" width={46} height={46} draggable={false}
        style={{ display: 'block', flexShrink: 0, borderRadius: 12 }}
      />
      <div style={{ ...rounded(24, 900), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
      {right}
    </div>
  )
}

export function HomeCard({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ background: 'var(--paper)', borderRadius: 18, padding: 14, flexShrink: 0, ...style }}>{children}</div>
}

/** 卡片的标题，右边可以放一句小字 */
export function HomeCardTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
      <span style={rounded(17, 900)}>{title}</span>
      {detail ? <span style={{ ...rounded(12.5, 700), color: 'var(--muted)' }}>{detail}</span> : null}
    </div>
  )
}

/** 强调色的主要按钮 */
export function AccentButton({ children, onClick, disabled = false, style }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; style?: React.CSSProperties }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{
      ...rounded(16, 800), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, flexShrink: 0,
      height: 44, padding: '0 18px', borderRadius: 13,
      ...(disabled ? { background: 'var(--panel2)', color: 'var(--muted)' } : { background: 'var(--accent)', color: 'var(--accentInk)' }), ...style,
    }}>
      {children}
    </button>
  )
}

/** 一列可以点的行（存档、设置这些），行之间一条细线 */
export function HomeRows({ children }: { children: React.ReactNode }) {
  return <div style={{ background: 'var(--paper)', borderRadius: 16, display: 'flex', flexDirection: 'column', overflow: 'hidden', flexShrink: 0 }}>{children}</div>
}

export function HomeRow({ icon, title, sub, detail, onClick, first = false }: { icon: string; title: string; sub?: string; detail?: string; onClick: () => void; first?: boolean }) {
  return (
    <button onClick={onClick} style={{
      display: 'flex', alignItems: 'center', gap: 11, minHeight: 50, padding: '8px 14px', textAlign: 'left', color: 'var(--ink)',
      boxShadow: first ? undefined : 'inset 0 1px 0 var(--line)',
    }}>
      <SFIcon name={icon} size={20} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={rounded(15.5, 700)}>{title}</span>
        {sub ? <span style={{ ...rounded(12.5, 600), color: 'var(--muted)' }}>{sub}</span> : null}
      </span>
      {detail ? <span style={{ ...rounded(13, 600), color: 'var(--muted)', flexShrink: 0 }}>{detail}</span> : null}
      <SFIcon name="chevron.right" size={14} color="var(--muted)" />
    </button>
  )
}

/** 两块并排的方块按钮（导入剧本、图片生成剧本） */
export function HomeTile({ icon, title, sub, onClick }: { icon: string; title: string; sub: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{
      flex: 1, minWidth: 0, background: 'var(--paper)', borderRadius: 16, padding: '12px 13px', color: 'var(--ink)',
      display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6, textAlign: 'left',
    }}>
      <SFIcon name={icon} size={21} />
      <span style={rounded(15, 800)}>{title}</span>
      <span style={{ ...rounded(12, 600), color: 'var(--muted)', marginTop: -2 }}>{sub}</span>
    </button>
  )
}
