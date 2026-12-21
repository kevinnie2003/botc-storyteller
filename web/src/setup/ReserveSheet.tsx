// 抽卡前给某个座位提前定好角色（比如照顾新手）：列出抽卡堆里的牌，按角色类型分组，点一张定给他
import type { Character } from '../game/types'
import { teamInk } from '../game/teams'
import { CachedImage } from '../ui/CachedImage'
import { MobilePage } from '../mobile/MobilePage'
import { rounded } from '../ui/kit'
import { ActionBar } from './ActionBar'
import { toggleReserve } from './drawCards'
import { barButton, phoneHint, usePagePad } from './styles'
import { t } from '../i18n'

const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon']
const EASE = '.35s cubic-bezier(.25,.9,.35,1)'

/** 一行：角色图标、名字（阵营色）、能力；定给这个座位的那张黑框，用不了的变淡 */
function Choice({ character, picked, unavailable, onTap }: { character: Character; picked: boolean; unavailable: boolean; onTap: () => void }) {
  const ink = teamInk(character.team)
  return (
    <button onClick={onTap} style={{
      display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '12px 16px', textAlign: 'left', cursor: 'pointer',
      background: 'var(--paper)', borderRadius: 18, color: 'var(--ink)',
      boxShadow: picked ? 'inset 0 0 0 3px var(--ink)' : `inset 4px 0 0 ${ink}`,
      opacity: unavailable && !picked ? 0.5 : 1, transition: `box-shadow ${EASE}, opacity ${EASE}`,
    }}>
      <span style={{ width: 60, height: 60, flexShrink: 0, borderRadius: '50%', background: 'var(--disc)', boxShadow: `inset 0 0 0 2px ${ink}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CachedImage url={character.imageURL} size={50} />
      </span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ ...rounded(20, 800), color: ink }}>{character.name}</span>
        <span style={{ ...rounded(15, 600), lineHeight: 1.4 }}>{character.ability}</span>
      </span>
    </button>
  )
}

export function ReserveSheet({ shown, deck, taken, reserved, onChange, seat, onClose }: {
  shown: boolean
  /** 抽卡堆 */
  deck: Character[]
  /** 已经被抽走的牌 */
  taken: ReadonlySet<number>
  /** 座位 → 定好的第几张，-1 是取消了 */
  reserved: ReadonlyMap<number, number>
  onChange: (m: Map<number, number>) => void
  /** 给哪个座位定 */
  seat: number
  onClose: () => void
}) {
  const pad = usePagePad()
  if (!shown) return null
  const mine = reserved.get(seat) ?? -1
  const others = new Set([...reserved].filter(([s]) => s !== seat).map(([, card]) => card))
  return (
    <MobilePage title={t('为{n}号提前选角色', { n: seat + 1 })} onClose={onClose} zIndex={118} scroll={false} bodyStyle={{ paddingBottom: 0 }}>
      <div className="scroll-hidden" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 8, padding: pad }}>
        <div style={{ ...phoneHint, paddingBottom: 4 }}>{t('点一张牌指定给这个座位，再点一下取消。变淡的牌已经抽走或指定了')}</div>
        {TEAMS.flatMap((team) => deck.flatMap((c, card) => (c.team !== team ? [] : [
          <Choice
            key={card}
            character={c}
            picked={card === mine}
            unavailable={taken.has(card) || others.has(card)}
            onTap={() => onChange(toggleReserve(reserved, seat, card, taken))}
          />,
        ])))}
      </div>
      <ActionBar>
        <button style={barButton()} onClick={onClose}>{t('返回')}</button>
        <button style={barButton(true)} onClick={onClose}>{t('确认')}</button>
      </ActionBar>
    </MobilePage>
  )
}
