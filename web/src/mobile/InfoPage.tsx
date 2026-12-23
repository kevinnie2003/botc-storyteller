// 手机版的“信息”页：大屏右边和中间那几块（局势、恶魔伪装、传奇角色、相克和提名提示）放到一页里
import { setGame, useGame } from '../game/store'
import { defaultCharacter, type Character } from '../game/types'
import { namesInPlay } from '../game/bluffs'
import { CachedImage } from '../ui/CachedImage'
import { SFIcon } from '../ui/SFIcon'
import { useFabledPress } from '../town/chipMenu'
import { rounded } from '../ui/kit'
import { TableInfo } from '../town/TableInfo'
import { UndoToast } from '../town/UndoToast'
import { ExtraCareView } from '../panels/ExtraCareView'
import { MobilePage } from './MobilePage'
import { t } from '../i18n'

const box: React.CSSProperties = { background: 'var(--paper)', borderRadius: 16, overflow: 'hidden' }
const heading: React.CSSProperties = { ...rounded(15, 800), color: 'var(--muted)', lineHeight: 1.2, padding: '0 4px' }

/** 恶魔伪装三格，点哪一格都打开选三个的那一页（overlays/BluffPage.tsx）。plain：不带外框（大屏右栏自己有卡片） */
export function Bluffs({ size = 54, plain = false }: { size?: number; plain?: boolean } = {}) {
  const bluffs = useGame((s) => s.notPresentedGoodCharacters)
  const assigned = useGame((s) => s.playersAssignedCharacters)
  const tags = useGame((s) => s.playersStates)
  const all = useGame((s) => s.playableCharacters)
  const names = namesInPlay(assigned, tags, all)
  return (
    <div data-tour="bluffs" style={{ ...(plain ? null : box), display: 'flex', justifyContent: 'space-around', padding: plain ? '2px 0' : '12px 6px' }}>
      {[0, 1, 2].map((index) => {
        const c = bluffs[index] ?? defaultCharacter
        return (
          <button
            key={index}
            onClick={() => setGame({ showBluffs: true })}
            aria-label={c.name ? t('恶魔伪装：{name}', { name: c.name }) : t('选恶魔伪装')}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: plain ? 1 : 4, padding: plain ? 3 : 6, borderRadius: 10, width: '30%', color: 'var(--ink)',
              // 伪装的角色在场上有人拿着：红框提醒
              boxShadow: names.has(c.name) ? 'inset 0 0 0 2.5px var(--warningRed)' : undefined,
            }}
          >
            {c.imageURL ? <CachedImage url={c.imageURL} size={size} /> : (
              <span style={{ width: size, height: size, borderRadius: '50%', boxShadow: 'inset 0 0 0 1.5px var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)' }}><SFIcon name="plus" size={Math.round(size * 0.4)} weight="bold" /></span>
            )}
            <span style={{ ...rounded(plain ? 11.5 : 14, 700), lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{c.name || '\u00a0'}</span>
          </button>
        )
      })}
    </div>
  )
}

function FabledItem({ character, size }: { character: Character; size: number }) {
  const press = useFabledPress(character)
  return (
    <div {...press} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: size + 20, flexShrink: 0, cursor: 'pointer' }}>
      <CachedImage url={character.imageURL} size={size} />
      <div style={{ ...rounded(12.5, 700), lineHeight: 1.2, textAlign: 'center' }}>{character.name}</div>
    </div>
  )
}

/** 已选的传奇角色，最后一个 ⊕ 加。plain：不带外框 */
export function Fabled({ size = 56, plain = false }: { size?: number; plain?: boolean } = {}) {
  const selected = useGame((s) => s.selectedFabledCharacters)
  return (
    <div data-tour="fabled" className="scroll-hidden" style={{ ...(plain ? null : box), display: 'flex', alignItems: 'center', gap: 8, padding: plain ? '3px 6px' : '10px 12px', overflowX: 'auto' }}>
      {selected.map((c) => <FabledItem key={c.id} character={c} size={size} />)}
      <button
        aria-label={t('加传奇角色')}
        onClick={() => setGame({ showFabledCharactersSelection: true })}
        style={{
          width: plain ? 30 : 44, height: plain ? 30 : 44, borderRadius: '50%', background: 'var(--panel2)', color: 'var(--ink)', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <SFIcon name="plus" size={plain ? 16 : 22} weight="bold" />
      </button>
      {selected.length === 0 ? <span style={{ ...rounded(plain ? 11.5 : 14, 600), color: 'var(--muted)' }}>{t('还没有传奇角色')}</span> : null}
    </div>
  )
}

export function InfoPage({ onClose }: { onClose: () => void }) {
  return (
    <MobilePage title={t('信息')} onClose={onClose} zIndex={60} bodyStyle={{ padding: '14px 12px calc(20px + env(safe-area-inset-bottom))', gap: 18 }}>
      <div data-tour="info" style={{ ...box, display: 'flex', flexDirection: 'column', gap: 4, padding: '12px 14px' }}>
        <TableInfo alive />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={heading}>{t('恶魔伪装')}</div>
        <Bluffs />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={heading}>{t('传奇角色')}</div>
        <Fabled />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={heading}>{t('相克和提示')}</div>
        <ExtraCareView />
      </div>

      <button
        data-tour="menu.infos"
        onClick={() => setGame({ showAllCharacterInfos: true })}
        style={{ ...box, display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', color: 'var(--ink)' }}
      >
        <SFIcon name="person.2.crop.square.stack" size={24} />
        <span style={{ ...rounded(17, 800), flex: 1, textAlign: 'left' }}>{t('全部角色能力')}</span>
        <SFIcon name="chevron.right" size={20} weight="bold" />
      </button>

      {/* 在这一页移除传奇角色、换恶魔伪装也能撤销（小镇底下那条被这一页盖住了） */}
      <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(20px + env(safe-area-inset-bottom))', display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
        <div style={{ pointerEvents: 'auto' }}><UndoToast /></div>
      </div>
    </MobilePage>
  )
}
