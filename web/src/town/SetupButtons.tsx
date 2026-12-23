// 配版时小镇卡片下面的按钮。还没发好角色：只有一个“配版”（自己选、AI 选是同一页，2026-12-22 用户要的，以前是两个按钮）；都发好了：最上面是“开始游戏”（开着联机房间时旁边有“发角色到玩家手机”），
// 下面是这时才用得上的“AI 补完配版”和一个小的“重新配版”
import { useEffect } from 'react'
import { setGame, useGame } from '../game/store'
import { useAIJobBusy } from '../ai/jobs'
import { draftIsMine, loadSetupDraft, openSetup } from '../setup/setupDraft'
import { bagCount, cardsNeeded, useSetupFlow } from '../setup/flowState'
import { useHost } from '../net/host'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { allDealt, beginGame } from './beginGame'
import { PlayerCount } from './PlayerCount'
import { t } from '../i18n'

const ink = (pct: number) => `color-mix(in srgb, currentColor ${pct}%, transparent)`
const row: React.CSSProperties = { display: 'flex', gap: 10 }
const pill: React.CSSProperties = {
  ...rounded(17, 800), lineHeight: 1.2, color: 'var(--ink)', minHeight: 56, padding: '10px 12px', flex: '1 1 0', minWidth: 0,
  background: 'var(--paper)', borderRadius: 28, textAlign: 'center',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
}

/** 带一句说明的大按钮：左边图标，右边名字和它做什么 */
function Tile({ icon, title, hint, main, disabled, onClick }: { icon: string; title: string; hint: string; main?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        flex: '1 1 0', minWidth: 0, minHeight: 68, padding: '10px 12px', borderRadius: 18, textAlign: 'left', lineHeight: 1.25,
        display: 'flex', alignItems: 'center', gap: 10,
        background: main ? 'var(--accent)' : 'var(--paper)', color: main ? 'var(--accentInk)' : 'var(--ink)', opacity: disabled ? 0.4 : 1,
      }}
    >
      <span style={{ display: 'flex', flexShrink: 0 }}><SFIcon name={icon} size={26} weight="semibold" /></span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span style={rounded(17, 900)}>{title}</span>
        <span style={{ ...rounded(13, 600), color: ink(70) }}>{hint}</span>
      </span>
    </button>
  )
}

export function SetupButtons({ wide = false }: { /** 大屏 */ wide?: boolean }) {
  const ready = useGame((s) => allDealt(s.playersAssignedCharacters))
  const room = useHost((s) => !!s.code)
  const players = useGame((s) => s.playerCount)
  const id = useGame((s) => s.gameID)
  const busy = useAIJobBusy('setup')
  const count = useSetupFlow(bagCount)
  // 刷新网页回来，上次选到一半的牌还在
  useEffect(loadSetupDraft, [id])
  // 选到一半回小镇：写着还在，免得以为没了
  const hint = !players ? t('先定好玩家人数') : busy ? t('AI 正在配版…') : count && draftIsMine() ? t('已选 {n} / {total} 张，点开接着配', { n: count, total: cardsNeeded(players) }) : t('自己选角色，或者让 AI 选')
  const small: React.CSSProperties = {
    ...rounded(15, 800), color: 'var(--ink)', minHeight: 40, padding: '0 16px', borderRadius: 20, background: 'var(--panel2)', border: 'none',
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: wide ? 30 : 16, width: '100%', maxWidth: wide ? 560 : undefined, margin: '0 auto' }}>
      {ready ? (
        <>
          <div data-tour="setup.start" style={row}>
            <button style={{ ...pill, ...rounded(19, 900), background: 'var(--accent)', color: 'var(--accentInk)' }} onClick={beginGame}>
              <SFIcon name="play.fill" size={20} />{t('开始游戏')}
            </button>
            {room ? (
              <button style={pill} onClick={() => useHost.setState({ showPanel: true, openDeal: true })}>{t('发角色到玩家手机')}</button>
            ) : null}
          </div>
          <div style={row}>
            <Tile icon="sparkles" title={t('AI 补完配版')} hint={t('安排醉酒、干扰项和恶魔伪装')} onClick={() => setGame({ showAIPostDraw: true })} />
          </div>
          <div data-tour="setup.buttons" style={{ display: 'flex', justifyContent: 'center' }}>
            <button style={small} onClick={() => openSetup()}>{t('重新配版')}</button>
          </div>
        </>
      ) : (
        <>
          {/* 人数在这里就能改，不用先打开右上角的“更多”（2026-12-22） */}
          <PlayerCount label={t('玩家人数')} style={{ background: 'var(--paper)', borderRadius: 18 }} />
          <div data-tour="setup.buttons" style={row}>
            <Tile main disabled={!players} icon="person.2.crop.square.stack" title={t('配版')} hint={hint} onClick={() => openSetup()} />
          </div>
        </>
      )}
    </div>
  )
}
