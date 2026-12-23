// 血染钟楼新手规则：主网站的 /rules/，玩家页也能打开（盖在房间上面）。
// 先是目录，点一章看一章，底下上一章、下一章；大屏左边一直放着目录。看过的章节记在 localStorage 的 RulesRead，目录里打勾。
// 打开哪一章写在网址的 # 后面，手机上的返回键回到目录
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { t } from '../i18n'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { safeBottom, safeTop } from '../ui/HomeKit'
import { NightSky } from '../home/NightBanner'
import { chapters, type Chapter } from './chapters'
import { useRoles } from './roles'

const READ_KEY = 'RulesRead'
const readList = (): string[] => { try { return JSON.parse(localStorage.getItem(READ_KEY) ?? '[]') as string[] } catch { return [] } }

const mq = window.matchMedia('(min-width: 900px) and (min-height: 500px)')
const useWide = () => useSyncExternalStore((cb) => { mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb) }, () => mq.matches)

/** 网址 # 后面是哪一章 */
function chapterFromHash(list: { id: string }[]): string {
  const id = location.hash.slice(1)
  return list.some((c) => c.id === id) ? id : ''
}

export function RulesPage({ onClose, overlay = false }: { onClose: () => void; overlay?: boolean }) {
  const list = useMemo(() => chapters(), [])
  const roles = useRoles()
  const wide = useWide()
  const [open, setOpen] = useState(() => chapterFromHash(list))
  const [read, setRead] = useState(readList)
  const scroller = useRef<HTMLDivElement>(null)
  // 从目录点进来的才有一条历史可以退；直接打开某一章的网址时“目录”只换网址
  const pushed = useRef(false)

  useEffect(() => {
    const back = () => { pushed.current = false; setOpen(chapterFromHash(list)) }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [list])
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
    if (!open) return
    setRead((prev) => {
      if (prev.includes(open)) return prev
      const next = [...prev, open]
      try { localStorage.setItem(READ_KEY, JSON.stringify(next)) } catch { /* 存不了就算了 */ }
      return next
    })
  }, [open])

  const go = (id: string) => {
    if (id === open) return
    // 从目录进一章加一条历史（返回键回目录）；章节之间换着看不加
    if (!open && id) { history.pushState(history.state, '', `#${id}`); pushed.current = true }
    else if (open && !id && pushed.current) { pushed.current = false; history.back(); return }
    else history.replaceState(history.state, '', id ? `#${id}` : location.pathname + location.search)
    setOpen(id)
  }
  const index = list.findIndex((c) => c.id === open)
  const chapter = index >= 0 ? list[index] : null
  const close = () => { if (location.hash) history.replaceState(history.state, '', location.pathname + location.search); onClose() }

  const toc = <Toc list={list} read={read} open={open} onOpen={go} />
  const body = chapter ? <ChapterView key={chapter.id} c={chapter} n={index + 1} roles={roles} prev={list[index - 1]} next={list[index + 1]} onGo={go} onDone={() => go('')} /> : null

  return (
    <div style={{
      position: overlay ? 'fixed' : 'absolute', inset: 0, zIndex: overlay ? 60 : undefined, display: 'flex', flexDirection: 'column',
      background: 'var(--mainbg)', color: 'var(--ink)', paddingTop: overlay ? safeTop : undefined,
    }}>
      <div style={{ flexShrink: 0, borderBottom: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: wide ? '14px 28px' : '10px 14px', maxWidth: wide ? 1256 : undefined, margin: '0 auto', boxSizing: 'border-box' }}>
        <button onClick={chapter && !wide ? () => go('') : close} style={{ ...rounded(15.5, 800), display: 'flex', alignItems: 'center', gap: 3, height: 38, padding: '0 14px 0 9px', borderRadius: 999, background: 'var(--panel2)', color: 'var(--ink)', flexShrink: 0 }}>
          <SFIcon name="chevron.left" size={16} weight="bold" />{chapter && !wide ? t('目录') : t('返回')}
        </button>
        <div style={{ ...rounded(17, 900), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('血染钟楼新手规则')}</div>
        <span style={{ ...rounded(13, 700), color: 'var(--muted)', flexShrink: 0 }}>{/* 只数那九章，小测验和名词解释不算 */}{t('看过 {n}/{all}', { n: list.filter((c) => c.numbered && read.includes(c.id)).length, all: list.filter((c) => c.numbered).length })}</span>
      </div>
      </div>
      {wide ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', maxWidth: 1256, width: '100%', margin: '0 auto' }}>
          <div className="scroll-hidden" style={{ width: 300, flexShrink: 0, overflowY: 'auto', padding: '22px 18px 30px 28px' }}>{toc}</div>
          <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '26px 36px 40px' }}>
            {body ?? <Cover onStart={() => go(list[0].id)} />}
          </div>
        </div>
      ) : (
        <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: `14px 16px ${overlay ? safeBottom : '30px'}` }}>
          {body ?? <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 560, margin: '0 auto' }}><Cover onStart={() => go(list[0].id)} />{toc}</div>}
        </div>
      )}
    </div>
  )
}

/** 目录上面的夜空：一句话说这是什么，大按钮从第一章开始 */
function Cover({ onStart }: { onStart: () => void }) {
  return (
    <NightSky moon={{ width: 54, height: 54, right: 22, top: 20 }} skyline={70} stars="100px" style={{ borderRadius: 24, padding: '24px 20px 62px', display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 680, margin: '0 auto' }}>
      <div style={{ ...rounded(26, 900), lineHeight: 1.25, color: '#fff', paddingRight: 60 }}>{t('第一次玩血染钟楼？')}</div>
      <div style={{ ...rounded(15, 500), lineHeight: 1.6, color: 'rgba(255,255,255,.78)', textWrap: 'pretty' }}>{t('九章，十分钟左右看完，每章都有能动手点的例子。看完做个小测验，就能上桌了。')}</div>
      <button onClick={onStart} style={{ ...rounded(16, 900), alignSelf: 'flex-start', height: 44, padding: '0 22px', marginTop: 6, borderRadius: 13, background: '#fff', color: '#14182b' }}>{t('从头开始')}</button>
    </NightSky>
  )
}

function Toc({ list, read, open, onOpen }: { list: Chapter[]; read: string[]; open: string; onOpen: (id: string) => void }) {
  let n = 0
  return (
    <div style={{ background: 'var(--paper)', borderRadius: 18, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      {list.map((c, i) => {
        const num = c.numbered ? ++n : 0, on = c.id === open, done = read.includes(c.id)
        return (
          <button key={c.id} onClick={() => onOpen(c.id)} aria-current={on ? 'page' : undefined} style={{
            display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', textAlign: 'left', color: 'var(--ink)',
            background: on ? 'var(--panel2)' : 'transparent', boxShadow: i ? 'inset 0 1px 0 var(--line)' : undefined,
          }}>
            <span style={{
              width: 30, height: 30, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...rounded(14, 900),
              background: done ? 'var(--accent)' : 'transparent', color: done ? 'var(--accentInk)' : 'var(--ink)', border: done ? 'none' : '1.5px solid var(--line)',
            }}>{done && !c.numbered ? <SFIcon name="checkmark" size={14} weight="bold" /> : num || <SFIcon name={c.id === 'quiz' ? 'questionmark.circle' : 'doc'} size={15} />}</span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
              <span style={rounded(15.5, 800)}>{c.title}</span>
              <span style={{ ...rounded(12.5, 600), color: 'var(--muted)' }}>{c.sub}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function ChapterView({ c, n, roles, prev, next, onGo, onDone }: { c: Chapter; n: number; roles: ReturnType<typeof useRoles>; prev?: Chapter; next?: Chapter; onGo: (id: string) => void; onDone: () => void }) {
  return (
    <article style={{ maxWidth: 640, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <header style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 4 }}>
        <span style={{ ...rounded(13.5, 800), color: 'var(--muted)' }}>{c.numbered ? t('第 {n} 章', { n }) : c.sub}</span>
        <h2 style={{ ...rounded(28, 900), margin: 0, lineHeight: 1.25 }}>{c.title}</h2>
      </header>
      {c.body(roles)}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        {prev ? (
          <button onClick={() => onGo(prev.id)} style={{ ...rounded(15, 800), flex: 1, minHeight: 56, padding: '8px 12px', borderRadius: 14, background: 'var(--panel2)', color: 'var(--ink)', textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 1 }}>
            <span style={{ ...rounded(12, 700), color: 'var(--muted)' }}>{t('上一章')}</span>{prev.title}
          </button>
        ) : null}
        <button onClick={() => (next ? onGo(next.id) : onDone())} style={{ ...rounded(15, 900), flex: 2, minHeight: 56, padding: '8px 14px', borderRadius: 14, background: 'var(--accent)', color: 'var(--accentInk)', textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 1 }}>
          <span style={{ ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 70%, transparent)' }}>{next ? t('下一章') : t('看完了')}</span>{next ? next.title : t('回到目录')}
        </button>
      </div>
    </article>
  )
}
