// 点开成就徽章看到的详情卡片：上面一枚大徽章（稀有的外圈是金色、背景带光），名字、说明、状态，
// 没到顶的有进度条，分级的列出每一级（到了的实心打勾，下一级虚线描黑，后面的淡）。点外面、按 Esc、点“好”关掉
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Check, Star } from 'lucide-react'
import { rounded } from '../ui/kit'
import { useBackLayer } from '../ui/backLayer'
import { t } from '../i18n'
import { badgeFace } from './badgeLook'
import { isRare, type Achievement, type BadgeInfo, type TierBadge } from './achievements'
import { BadgeGlyph } from './badgeIcons'

const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`

function RarePill({ text }: { text: string }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 9px 3px 7px', borderRadius: 999,
      background: 'var(--fabled)', color: '#000', ...rounded(12.5, 900), lineHeight: 1.2,
    }}>
      <Star size={11} strokeWidth={2.5} fill="currentColor" />{text}
    </span>
  )
}

function StatusPill({ done, text }: { done: boolean; text: string }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 9px', borderRadius: 999, ...rounded(12.5, 900), lineHeight: 1.2,
      background: done ? 'var(--ink)' : 'var(--panel2)', color: done ? 'var(--paper)' : dim(55),
      border: done ? '2px solid var(--ink)' : `2px dashed ${dim(35)}`,
    }}>
      {done ? <Check size={12} strokeWidth={3.2} /> : null}{text}
    </span>
  )
}

/** 分级成就的一级：左边小徽章（中间连一条线），右边名字、说明，到了的打勾，没到的写要多少 */
function TierRow({ b, i, a, last, rare }: { b: TierBadge; i: number; a: Achievement; last: boolean; rare: boolean }) {
  const got = i < a.level
  const next = i === a.level
  const icon = b.icon
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'stretch' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 36, flexShrink: 0 }}>
        <span style={{
          position: 'relative', width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          ...(got ? badgeFace(a.id, i + 1, a.levels, true) : {
            background: 'var(--paper)', color: next ? 'var(--ink)' : dim(30), border: `2.5px dashed ${next ? 'var(--ink)' : dim(28)}`,
          }),
        }}>
          <BadgeGlyph name={icon} size={17} />
          {rare ? (
            <span style={{
              position: 'absolute', left: -5, top: -5, width: 16, height: 16, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'var(--fabled)', color: '#000', border: '2px solid var(--paper)',
            }}><Star size={8} strokeWidth={2.5} fill="currentColor" /></span>
          ) : null}
        </span>
        {last ? null : <span style={{ flex: 1, width: 2.5, minHeight: 10, background: got && i + 1 < a.level ? 'var(--ink)' : dim(20) }} />}
      </div>
      <div style={{ flex: 1, minWidth: 0, paddingBottom: last ? 0 : 12, paddingTop: 2 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{ ...rounded(15.5, 900), color: got || next ? 'var(--ink)' : dim(50), flex: 1, minWidth: 0 }}>{b.name()}</span>
          {got
            ? <Check size={16} strokeWidth={3} style={{ flexShrink: 0, alignSelf: 'center' }} />
            : <span style={{ ...rounded(12.5, 800), color: dim(next ? 60 : 40), flexShrink: 0 }}>{next ? `${a.have}/${b.need}` : b.need}</span>}
        </div>
        <div style={{ ...rounded(12.5, 600), color: dim(got || next ? 60 : 40), lineHeight: 1.35, marginTop: 1 }}>{b.desc()}</div>
      </div>
    </div>
  )
}

export function AchievementDetail({ a, now, tiers, onClose }: {
  a: Achievement
  now: BadgeInfo
  tiers: readonly BadgeInfo[]
  onClose: () => void
}) {
  useBackLayer(true, onClose)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const icon = now.icon
  const tiered = tiers.length > 1
  const rare = isRare(a.id, a.level)
  const full = a.level >= a.levels
  const pct = Math.max(0, Math.min(1, a.need ? a.have / a.need : 0))
  const status = !a.done ? t('未达成') : a.times && a.times > 1 ? t('已达成 {n} 次', { n: a.times }) : tiered && !full ? t('第 {n}/{all} 级', { n: a.level, all: a.levels }) : t('已达成')
  // 头图的底：稀有的金色光晕，其他的纸色加点点
  const glow = rare && a.done
    ? 'radial-gradient(circle at 50% 62%, color-mix(in srgb, var(--fabled) 70%, transparent) 0, color-mix(in srgb, var(--fabled) 22%, transparent) 46%, transparent 72%)'
    : `radial-gradient(circle at 50% 62%, ${dim(10)} 0, transparent 60%)`

  return createPortal(
    // 徽章是个按钮，这里的点击不要冒泡回去（React 的 portal 事件会沿组件树冒泡）
    <div
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose() }}
      style={{
        position: 'fixed', inset: 0, zIndex: 3000, background: 'var(--sheetdim)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 16, animation: 'st-fade .15s ease-out',
      }}
    >
      <div role="dialog" aria-label={now.name()} className="scroll-hidden st-raised" style={{
        width: 340, maxWidth: '100%', maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', background: 'var(--paper)', color: 'var(--ink)',
        borderRadius: 24, border: '1px solid var(--line)', boxShadow: '0 12px 36px rgba(0,0,0,0.28)', animation: 'st-pop .22s ease-out',
        display: 'flex', flexDirection: 'column',
      }}>
        {/* 头图：一圈光上一枚大徽章 */}
        <div style={{
          position: 'relative', flexShrink: 0, height: 150, display: 'flex', alignItems: 'center', justifyContent: 'center',
          borderBottom: '1px solid var(--line)', background: `${glow}, var(--mainbg)`,
          borderRadius: '21px 21px 0 0',
        }}>
          <span style={{
            position: 'relative', width: 92, height: 92, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
            ...badgeFace(a.id, a.level, a.levels, a.done, 3),
            ...(a.done ? {} : { background: 'var(--paper)' }),
            // 达成的外面再套一圈（稀有的是金圈）
            boxShadow: a.done ? `${badgeFace(a.id, a.level, a.levels, true, 3).boxShadow ?? '0 0 0 0 transparent'}, 0 0 0 5px var(--paper), 0 0 0 8.5px ${rare ? 'var(--fabled)' : 'var(--ink)'}` : 'none',
          }}>
            <BadgeGlyph name={icon} size={44} />
            {rare ? (
              <span style={{
                position: 'absolute', right: -10, top: -10, width: 30, height: 30, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'var(--fabled)', color: '#000', border: '3px solid var(--paper)', opacity: a.done ? 1 : 0.6,
              }}><Star size={15} strokeWidth={2.5} fill="currentColor" /></span>
            ) : null}
            {a.times && a.times > 1 ? (
              <span style={{
                position: 'absolute', right: -14, bottom: -6, padding: '2px 8px', borderRadius: 999,
                background: 'var(--paper)', color: 'var(--ink)', border: '1px solid var(--line)', ...rounded(14, 900), lineHeight: 1.2,
              }}>×{a.times}</span>
            ) : null}
          </span>
        </div>

        <div style={{ padding: '16px 20px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }}>
            <div style={{ ...rounded(24, 900), lineHeight: 1.15 }}>{now.name()}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
              <StatusPill done={a.done} text={status} />
              {rare ? <RarePill text={t('稀有成就')} /> : null}
            </div>
            {tiered ? null : <div style={{ ...rounded(15.5, 600), color: dim(70), lineHeight: 1.4 }}>{now.desc()}</div>}
          </div>

          {/* 进度条：不分级的、分级还没到顶的 */}
          {!full && !tiered && a.need > 1 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', ...rounded(12.5, 800), color: dim(55) }}>
                <span>{t('进度')}</span><span>{a.have}/{a.need}</span>
              </div>
              <div style={{ height: 12, borderRadius: 999, border: '1px solid var(--line)', overflow: 'hidden', background: 'var(--mainbg)' }}>
                <div style={{ width: `${pct * 100}%`, height: '100%', background: 'var(--ink)', borderRadius: 999 }} />
              </div>
            </div>
          ) : null}

          {tiered ? (
            <div style={{ display: 'flex', flexDirection: 'column', padding: '12px 12px 12px 10px', borderRadius: 16, border: `2.5px solid ${dim(15)}`, background: 'color-mix(in srgb, var(--mainbg) 45%, transparent)' }}>
              {(tiers as readonly TierBadge[]).map((b, i) => (
                <TierRow key={i} b={b} i={i} a={a} last={i === tiers.length - 1} rare={isRare(a.id, i + 1)} />
              ))}
            </div>
          ) : null}

          <button onClick={onClose} style={{
            ...rounded(17, 700), marginTop: 4, padding: '10px 14px', borderRadius: 14, border: '1px solid var(--line)',
            background: 'var(--ink)', color: 'var(--paper)',
          }}>{t('好')}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
