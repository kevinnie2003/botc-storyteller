// 全部角色的能力，对应 SubViews/characterInfo/AllCharacterInfosView.swift（左右两边是首夜、其他夜晚的顺序）
import { useState } from 'react'
import type { Character, Jinx, OrderInfo } from '../game/types'
import { game, setGame, useGame } from '../game/store'
import { demonInfo, minionInfo } from '../game/builtins'
import { defaultInfoOrder } from '../game/nightOrder'
import { CachedImage } from '../ui/CachedImage'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { CloseButton, HeaderButton, MobilePage } from '../mobile/MobilePage'
import { OverlayLayer, SAFE_BOTTOM, SAFE_TOP, Spinner } from './common'
import { preloadImages, renderToPng, saveImages, timestampName } from './exportImage'
import { isEnglish, t } from '../i18n'

type ExportImages = Record<string, string> | null

/** 平时用 CachedImage；存图时用先下载好的图（下载不了就空着） */
function CharacterDisplayImage({ url, size, exportImages }: { url: string; size: number; exportImages: ExportImages }) {
  if (exportImages) {
    const data = exportImages[url]
    return data
      ? <img src={data} alt="" style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0, display: 'block' }} />
      : <div style={{ width: size, height: size, flexShrink: 0 }} />
  }
  return <CachedImage url={url} size={size} />
}

function CharacterInfoCard({ character, color, exportImages }: { character: Character; color: string; exportImages: ExportImages }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, width: '100%' }}>
      <div style={{ padding: 16, flexShrink: 0 }}>
        <CharacterDisplayImage url={character.imageURL} size={40} exportImages={exportImages} />
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ ...rounded(25, 700), color }}>{character.name}</div>
        <div style={rounded(23, 600)}>{character.ability}</div>
      </div>
    </div>
  )
}

/** 一条相克规则（或剧本里写的特殊状态）：有图标的显示图标，名字用墨色 */
function JinxCard({ jinx, exportImages }: { jinx: Jinx; exportImages: ExportImages }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, width: '100%' }}>
      <div style={{ padding: 16, flexShrink: 0 }}>
        {jinx.type !== 0 && jinx.imageURL
          ? <CharacterDisplayImage url={jinx.imageURL} size={40} exportImages={exportImages} />
          : <div style={{ width: 40, height: 40 }} />}
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={rounded(25, 700)}>{jinx.name}</div>
        <div style={{ ...rounded(23, 600), whiteSpace: 'pre-line' }}>{jinx.description}</div>
      </div>
    </div>
  )
}

function CharacterRoleTitle({ label, color, collapsed }: { label: string; color: string; collapsed: boolean }) {
  // iPad 上在 ScrollView 里时，两栏角色的 layoutPriority 更高，竖排标题被挤成 0 宽看不见（只剩 8 的间距）；
  // 存成长图时（fixedSize）才显示出来
  if (collapsed) return <div style={{ width: 0, flexShrink: 0 }} />
  // 英文一个字母一行太长，整个词竖着转过来写
  if (isEnglish) {
    return (
      <div style={{ padding: '16px 0', flexShrink: 0 }}>
        <div style={{ ...rounded(30, 900), color, lineHeight: 1.2, writingMode: 'vertical-rl', whiteSpace: 'nowrap' }}>{label}</div>
      </div>
    )
  }
  const letters = [...label]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, flexShrink: 0 }}>
      <div style={{ height: 8 }} />
      {letters.map((l, i) => <div key={i} style={{ ...rounded(30, 900), color, lineHeight: 1.2 }}>{l}</div>)}
      <div style={{ height: 8 }} />
    </div>
  )
}

function CharacterRoleSection({ label, characters, color, exportImages }: {
  label: string
  characters: Character[]
  color: string
  exportImages: ExportImages
}) {
  if (characters.length === 0) return null
  const middle = Math.ceil(characters.length / 2)
  const column = (list: Character[]) => (
    <div style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {list.map((c, i) => (
        <div key={`${c.id}-${i}`} style={{ paddingBottom: 10 }}>
          <CharacterInfoCard character={c} color={color} exportImages={exportImages} />
        </div>
      ))}
    </div>
  )
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <CharacterRoleTitle label={label} color={color} collapsed={!exportImages} />
        {characters.length === 1 ? column(characters) : (
          <>
            {column(characters.slice(0, middle))}
            {column(characters.slice(middle))}
          </>
        )}
      </div>
      <div style={{ padding: '30px 0' }}>
        <div style={{ height: 4, background: 'var(--ink)' }} />
      </div>
    </>
  )
}

function NightOrderColumn({ label, orders, exportImages }: {
  /** “首个夜晚”：中文前两个字一行、后两个字一行，英文按空格分两行 */
  label: string
  orders: OrderInfo[]
  exportImages: ExportImages
}) {
  const [top, bottom] = isEnglish ? label.split(' ') : [label.slice(0, 2), label.slice(2)]
  return (
    <div style={{ width: 50, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
      <div style={{ height: 200, flexShrink: 0 }} />
      <div style={{ ...rounded(isEnglish ? 17 : 20, 900), marginBottom: -5 }}>{top}</div>
      <div style={rounded(isEnglish ? 17 : 20, 900)}>{bottom}</div>
      {orders.map((o, i) => (
        <CharacterDisplayImage key={i} url={o.imageURL} size={40} exportImages={exportImages} />
      ))}
      <div style={{ height: 8, flexShrink: 0 }} />
    </div>
  )
}

export interface LayoutData {
  playableCharacters: Character[]
  travelersInPlay: Character[]
  fabledInPlay: Character[]
  /** 剧本的相克规则和特殊状态（说书人那边的 jinxList） */
  jinxes?: Jinx[]
  /** “所有爪牙”“恶魔”在首夜顺序里的位置（以前的房间没有，按角色的编号认） */
  infoOrder?: [number, number]
}

/** 剧本自己写的特殊规则和相克规则分两段 */
const ruleSections = (jinxes: Jinx[] = []): [string, Jinx[]][] =>
  ([[t('特殊规则'), jinxes.filter((j) => j.type === 0)], [t('相克规则'), jinxes.filter((j) => j.type !== 0)]] as [string, Jinx[]][]).filter(([, list]) => list.length)

function nightOrders(playable: Character[], infoOrder = defaultInfoOrder(playable)) {
  const pick = (first: boolean) => playable
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => (first ? c.firstNightOrder : c.otherNightOrder) !== 0 && c.team !== 'fabled' && c.team !== 'traveler')
    .map(({ c, i }): OrderInfo => ({
      order: first ? c.firstNightOrder : c.otherNightOrder,
      reminder: first ? c.firstNightReminder : c.otherNightReminder,
      playerID: i, imageURL: c.imageURL, characterName: c.name, team: c.team,
    }))
  const first = [...pick(true), { ...minionInfo, order: infoOrder[0] }, { ...demonInfo, order: infoOrder[1] }].sort((a, b) => a.order - b.order)
  const other = pick(false).sort((a, b) => a.order - b.order)
  return { first, other }
}

/** AllCharacterInfosLayout 的内容：宽 900 */
function LayoutContent({ data, exportImages }: { data: LayoutData; exportImages: ExportImages }) {
  const { playableCharacters: playable, travelersInPlay, fabledInPlay } = data
  const travelerNames = travelersInPlay.map((c) => c.name)
  const { first, other } = nightOrders(playable, data.infoOrder)
  const sections: [string, Character[], string][] = [
    [t('镇民'), playable.filter((c) => c.team === 'townsfolk'), 'var(--townsfolk)'],
    [t('外来者'), playable.filter((c) => c.team === 'outsider'), 'var(--outsider)'],
    [t('爪牙'), playable.filter((c) => c.team === 'minion'), 'var(--minion)'],
    [t('恶魔'), playable.filter((c) => c.team === 'demon'), 'var(--demon)'],
    [t('剧本传奇角色'), fabledInPlay, 'var(--fabled)'],
    [t('剧本旅行者'), travelersInPlay, 'var(--traveler)'],
    [t('官方旅行者'), playable.filter((c) => c.team === 'traveler' && !travelerNames.includes(c.name)), 'var(--traveler)'],
  ]
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 20, width: 900, color: 'var(--ink)' }}>
      <NightOrderColumn label={t('首个夜晚')} orders={first} exportImages={exportImages} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {sections.map(([label, chars, color], i) => (
          <CharacterRoleSection key={i} label={label} characters={chars} color={color} exportImages={exportImages} />
        ))}
        {ruleSections(data.jinxes).map(([label, rules]) => (
          <div key={label} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, paddingBottom: 30 }}>
            <CharacterRoleTitle label={label} color="var(--ink)" collapsed={!exportImages} />
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {rules.map((j, i) => <div key={i} style={{ paddingBottom: 10 }}><JinxCard jinx={j} exportImages={exportImages} /></div>)}
            </div>
          </div>
        ))}
      </div>
      <NightOrderColumn label={t('其他夜晚')} orders={other} exportImages={exportImages} />
    </div>
  )
}

export function AllCharacterInfos() {
  const show = useGame((s) => s.showAllCharacterInfos)
  return show ? <AllCharacterInfosView /> : null
}

function AllCharacterInfosView() {
  const compact = useCompact()
  const playableCharacters = useGame((s) => s.playableCharacters)
  const travelersInPlay = useGame((s) => s.travelers)
  const fabledInPlay = useGame((s) => s.fabled)
  const jinxes = useGame((s) => s.jinxList)
  const infoOrder = useGame((s) => s.infoOrder)
  const [isSavingImage, setIsSavingImage] = useState(false)
  const data = { playableCharacters, travelersInPlay, fabledInPlay, jinxes, infoOrder }

  const saveAsImage = async () => {
    setIsSavingImage(true)
    const s = game()
    await saveCharacterInfosImage({ playableCharacters: s.playableCharacters, travelersInPlay: s.travelers, fabledInPlay: s.fabled, jinxes: s.jinxList, infoOrder: s.infoOrder }, s.playName)
    setIsSavingImage(false)
  }

  if (compact) {
    return <PhoneAllCharacterInfos data={data} isSavingImage={isSavingImage} onSave={saveAsImage} onClose={() => setGame({ showAllCharacterInfos: false })} />
  }

  return (
    // iPad 上背景 ignoresSafeArea 把整个 ZStack 撑满屏幕：右上角的按钮离屏幕顶 20，ScrollView 也铺满整屏、内容从安全区下面开始
    <OverlayLayer zIndex={15} background="var(--mainbg)" ignoresSafeArea onClose={() => setGame({ showAllCharacterInfos: false })}>
      <div
        className="scroll-hidden"
        style={{
          position: 'relative', height: '100%', width: 960, padding: `${SAFE_TOP}px 30px ${SAFE_BOTTOM}px`, background: 'var(--mainbg)',
          overflowY: 'auto', overflowX: 'hidden',
        }}
      >
        <LayoutContent data={data} exportImages={null} />
      </div>
      <button
        onClick={saveAsImage}
        disabled={isSavingImage}
        style={{
          position: 'absolute', top: 20, right: 76, padding: 5, borderRadius: '50%',
          background: 'color-mix(in srgb, var(--paper) 55%, transparent)', backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)', color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <span style={{ position: 'relative', width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ opacity: isSavingImage ? 0 : 1 }}><SFIcon name="square.and.arrow.down" size={24} weight="bold" /></span>
          {isSavingImage ? <span style={{ position: 'absolute' }}><Spinner /></span> : null}
        </span>
      </button>
      <div style={{ position: 'absolute', top: 20, right: 20 }}><CloseButton onClick={() => setGame({ showAllCharacterInfos: false })} /></div>
    </OverlayLayer>
  )
}

/** 存成长图（iPad 那种两栏、左右是夜晚顺序的样子） */
export async function saveCharacterInfosImage(data: LayoutData, playName: string) {
  try {
    const urls = [
      ...data.playableCharacters.map((c) => c.imageURL),
      ...data.travelersInPlay.map((c) => c.imageURL),
      ...data.fabledInPlay.map((c) => c.imageURL),
      minionInfo.imageURL, demonInfo.imageURL,
    ]
    const images = await preloadImages(urls)
    const dataUrl = await renderToPng(
      <div style={{ width: 960, padding: '30px 30px', background: 'var(--mainbg)' }}>
        <LayoutContent data={data} exportImages={images} />
      </div>,
      960,
    )
    await saveImages([{ name: timestampName(playName ? `${t('角色能力')}-${playName}` : t('角色能力')), dataUrl }])
  } catch (e) {
    console.error('Failed to render all character infos image.', e)
  }
}

/** 一栏排下来的全部角色能力：上面是夜晚顺序（一排图标），下面每类角色一组，最后是特殊规则和相克规则。剧本库的预览也用 */
export function CharacterInfosBody({ data }: { data: LayoutData }) {
  const { playableCharacters: playable, travelersInPlay, fabledInPlay } = data
  const travelerNames = travelersInPlay.map((c) => c.name)
  const { first, other } = nightOrders(playable, data.infoOrder)
  const sections: [string, Character[], string][] = [
    [t('镇民'), playable.filter((c) => c.team === 'townsfolk'), 'var(--townsfolk)'],
    [t('外来者'), playable.filter((c) => c.team === 'outsider'), 'var(--outsider)'],
    [t('爪牙'), playable.filter((c) => c.team === 'minion'), 'var(--minion)'],
    [t('恶魔'), playable.filter((c) => c.team === 'demon'), 'var(--demon)'],
    [t('剧本传奇角色'), fabledInPlay, 'var(--fabled)'],
    [t('剧本旅行者'), travelersInPlay, 'var(--traveler)'],
    [t('官方旅行者'), playable.filter((c) => c.team === 'traveler' && !travelerNames.includes(c.name)), 'var(--traveler)'],
  ]
  const orderRow = (label: string, orders: OrderInfo[]) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ ...rounded(16, 900) }}>{label}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {orders.map((o, i) => <CachedImage key={i} url={o.imageURL} size={36} />)}
      </div>
    </div>
  )
  return (
    <>
      <div style={{
        display: 'flex', flexDirection: 'column', gap: 12, padding: '12px 14px', background: 'var(--paper)',
        borderRadius: 14, outline: '3px solid var(--ink)', outlineOffset: -1.5,
      }}>
        {orderRow(t('首个夜晚'), first)}
        {orderRow(t('其他夜晚'), other)}
      </div>
      {sections.map(([title, chars, color]) => (chars.length === 0 ? null : (
        <div key={title} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ ...rounded(20, 900), color, padding: '6px 2px 4px', borderBottom: '3px solid var(--ink)' }}>{title}</div>
          {chars.map((c, i) => (
            <div key={`${c.id}-${i}`} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0' }}>
              <CachedImage url={c.imageURL} size={40} />
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div style={{ ...rounded(17, 800), color, lineHeight: 1.25 }}>{c.name}</div>
                <div style={{ ...rounded(15, 600), lineHeight: 1.45, wordBreak: 'break-word' }}>{c.ability}</div>
              </div>
            </div>
          ))}
        </div>
      )))}
      {ruleSections(data.jinxes).map(([label, rules]) => (
        <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ ...rounded(20, 900), padding: '6px 2px 4px', borderBottom: '3px solid var(--ink)' }}>{label}</div>
          {rules.map((j, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0' }}>
              {j.type !== 0 && j.imageURL ? <CachedImage url={j.imageURL} size={40} /> : <div style={{ width: 40, flexShrink: 0 }} />}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div style={{ ...rounded(17, 800), lineHeight: 1.25 }}>{j.name}</div>
                <div style={{ ...rounded(15, 600), lineHeight: 1.45, wordBreak: 'break-word', whiteSpace: 'pre-line' }}>{j.description}</div>
              </div>
            </div>
          ))}
        </div>
      ))}
    </>
  )
}

// 手机版：一栏排下来。上面是首夜、其他夜晚的顺序（一排图标），下面每类角色一组。
// 说书人联机的玩家页面也用这一页（玩家看到的和说书人一样）
export function PhoneAllCharacterInfos({ data, isSavingImage, onSave, onClose }: {
  data: LayoutData
  isSavingImage: boolean
  onSave: () => void
  onClose: () => void
}) {
  return (
    <MobilePage
      title={t('全部角色能力')}
      zIndex={115}
      onClose={onClose}
      right={<HeaderButton icon="square.and.arrow.down" label={isSavingImage ? t('存图中') : t('存图')} onClick={onSave} disabled={isSavingImage} />}
      bodyStyle={{ padding: '12px 12px calc(24px + env(safe-area-inset-bottom))', gap: 14 }}
    >
      <CharacterInfosBody data={data} />
    </MobilePage>
  )
}
