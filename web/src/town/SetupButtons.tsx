// 配版时小镇卡片下面的按钮。还没发好角色：选一种配版方式；都发好了：最上面是“开始游戏”（开着联机房间时旁边有“发角色到玩家手机”），
// 下面是这时才用得上的“AI 补完配版”，两种配版缩成一行小的“重新配版”
import { setGame, useGame } from '../game/store'
import { useHost } from '../net/host'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { allDealt, beginGame } from './beginGame'
import { t } from '../i18n'

const ink = (pct: number) => `color-mix(in srgb, currentColor ${pct}%, transparent)`
const row: React.CSSProperties = { display: 'flex', gap: 10 }
const pill: React.CSSProperties = {
  ...rounded(17, 800), lineHeight: 1.2, color: 'var(--ink)', minHeight: 56, padding: '10px 12px', flex: '1 1 0', minWidth: 0,
  background: 'var(--mainbg)', borderRadius: 28, outline: '1px solid var(--line)', outlineOffset: -1.5, textAlign: 'center',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
}

/** 带一句说明的大按钮：左边图标，右边名字和它做什么 */
function Tile({ icon, title, hint, main, onClick }: { icon: string; title: string; hint: string; main?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        flex: '1 1 0', minWidth: 0, minHeight: 68, padding: '10px 12px', borderRadius: 18, textAlign: 'left', lineHeight: 1.25,
        display: 'flex', alignItems: 'center', gap: 10, outline: '1px solid var(--line)', outlineOffset: -1.5,
        background: main ? 'var(--accent)' : 'var(--mainbg)', color: main ? 'var(--accentInk)' : 'var(--ink)',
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

const bySelf = () => setGame({ showSetup: true })
const byAI = () => setGame({ openAISetupOnAppear: true, showSetup: true })

export function SetupButtons({ wide = false }: { /** 大屏 */ wide?: boolean }) {
  const ready = useGame((s) => allDealt(s.playersAssignedCharacters))
  const room = useHost((s) => !!s.code)
  const small: React.CSSProperties = {
    ...rounded(15, 800), color: 'var(--ink)', minHeight: 40, padding: '0 16px', borderRadius: 20, background: 'var(--mainbg)',
    border: '2px solid color-mix(in srgb, var(--ink) 45%, transparent)',
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: wide ? 30 : 16, width: '100%', maxWidth: wide ? 560 : undefined }}>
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
          <div data-tour="setup.buttons" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <span style={{ ...rounded(15, 700), color: 'color-mix(in srgb, var(--ink) 60%, transparent)', paddingRight: 2 }}>{t('重新配版')}</span>
            <button style={small} onClick={bySelf}>{t('说书人配版')}</button>
            <button style={small} onClick={byAI}>{t('AI 配版')}</button>
          </div>
        </>
      ) : (
        <div data-tour="setup.buttons" style={row}>
          <Tile main icon="person.2.crop.square.stack" title={t('说书人配版')} hint={t('自己选，玩家抽牌')} onClick={bySelf} />
          <Tile icon="sparkles" title={t('AI 配版')} hint={t('AI 按剧本选角色')} onClick={byAI} />
        </div>
      )}
    </div>
  )
}
