// 全部角色能力：上面是首夜、其他夜晚的顺序（一排图标），下面每类角色一组，最后是特殊规则和相克规则。
// 说书人页、玩家页、剧本库的预览、存成的长图都用同一份内容（CharacterInfosBody），宽的地方排两栏
import { useState } from 'react'
import type { Character, Jinx, OrderInfo } from '../game/types'
import { game, setGame, useGame } from '../game/store'
import { demonInfo, minionInfo } from '../game/builtins'
import { defaultInfoOrder } from '../game/nightOrder'
import { teamInk } from '../game/teams'
import { lightVars } from '../ui/lightVars'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { HeaderButton } from '../mobile/MobilePage'
import { Page } from '../ui/Page'
import { preloadImages, renderToPng, saveImages, timestampName } from './exportImage'
import { t } from '../i18n'

export interface LayoutData {
  playableCharacters: Character[]
  travelersInPlay: Character[]
  fabledInPlay: Character[]
  /** 剧本的相克规则和特殊状态（说书人那边的 jinxList） */
  jinxes?: Jinx[]
  /** “所有爪牙”“恶魔”在首夜顺序里的位置（以前的房间没有，按角色的编号认） */
  infoOrder?: [number, number]
}

/** 存图时先下载好的图标（url → data URL）；平时为空，直接用 CachedImage */
type Images = Record<string, string> | undefined

function Icon({ url, size, images }: { url: string; size: number; images: Images }) {
  if (!images) return <CachedImage url={url} size={size} />
  const src = images[url]
  return src
    ? <img src={src} alt="" style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0, display: 'block' }} />
    : <div style={{ width: size, height: size, flexShrink: 0 }} />
}

/** 每类角色一组：标题、颜色、角色 */
function groupsOf(data: LayoutData): { title: string; color: string; list: Character[] }[] {
  const { playableCharacters: all, travelersInPlay: travelers, fabledInPlay: fabled } = data
  const inScript = new Set(travelers.map((c) => c.name))
  const of = (team: string) => all.filter((c) => c.team === team)
  return [
    { title: t('镇民'), color: teamInk('townsfolk'), list: of('townsfolk') },
    { title: t('外来者'), color: teamInk('outsider'), list: of('outsider') },
    { title: t('爪牙'), color: teamInk('minion'), list: of('minion') },
    { title: t('恶魔'), color: teamInk('demon'), list: of('demon') },
    { title: t('剧本传奇角色'), color: teamInk('fabled'), list: fabled },
    { title: t('剧本旅行者'), color: teamInk('traveler'), list: travelers },
    { title: t('官方旅行者'), color: teamInk('traveler'), list: of('traveler').filter((c) => !inScript.has(c.name)) },
  ].filter((g) => g.list.length > 0)
}

/** 剧本自己写的特殊规则（type 0）和相克规则分两段 */
function ruleGroups(jinxes: Jinx[] = []): { title: string; list: Jinx[] }[] {
  return [
    { title: t('特殊规则'), list: jinxes.filter((j) => j.type === 0) },
    { title: t('相克规则'), list: jinxes.filter((j) => j.type !== 0) },
  ].filter((g) => g.list.length > 0)
}

/** 首夜、其他夜晚要唤醒的角色，按顺序排好（首夜带上“所有爪牙”“恶魔”两行信息） */
function nightOrders(playable: Character[], infoOrder = defaultInfoOrder(playable)) {
  const wakes = (first: boolean): OrderInfo[] => playable.flatMap((c, i) => {
    const order = first ? c.firstNightOrder : c.otherNightOrder
    if (order === 0 || c.team === 'fabled' || c.team === 'traveler') return []
    return [{
      order, reminder: first ? c.firstNightReminder : c.otherNightReminder,
      playerID: i, imageURL: c.imageURL, characterName: c.name, team: c.team,
    }]
  })
  const byOrder = (a: OrderInfo, b: OrderInfo) => a.order - b.order
  return {
    first: [...wakes(true), { ...minionInfo, order: infoOrder[0] }, { ...demonInfo, order: infoOrder[1] }].sort(byOrder),
    other: wakes(false).sort(byOrder),
  }
}

/** 一行：图标、名字、说明 */
function Entry({ icon, name, text, color, images }: { icon?: string; name: string; text: string; color?: string; images: Images }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0', breakInside: 'avoid' }}>
      {icon ? <Icon url={icon} size={40} images={images} /> : <div style={{ width: 40, flexShrink: 0 }} />}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ ...rounded(17, 800), color, lineHeight: 1.25 }}>{name}</div>
        <div style={{ ...rounded(15, 600), lineHeight: 1.45, wordBreak: 'break-word', whiteSpace: 'pre-line' }}>{text}</div>
      </div>
    </div>
  )
}

function Group({ title, color, columns, children }: { title: string; color?: string; columns: number; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ ...rounded(20, 900), color, padding: '6px 2px 4px', borderBottom: '1px solid var(--line)' }}>{title}</div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, columnGap: 20 }}>{children}</div>
    </div>
  )
}

/** 全部角色能力的内容。columns：角色排几栏；images：存图时传先下载好的图标 */
export function CharacterInfosBody({ data, columns = 1, images }: { data: LayoutData; columns?: number; images?: Images }) {
  const { first, other } = nightOrders(data.playableCharacters, data.infoOrder)
  const orderRow = (label: string, orders: OrderInfo[]) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={rounded(16, 900)}>{label}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {orders.map((o, i) => <Icon key={i} url={o.imageURL} size={36} images={images} />)}
      </div>
    </div>
  )
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '12px 14px', background: 'var(--paper)', borderRadius: 14 }}>
        {orderRow(t('首个夜晚'), first)}
        {orderRow(t('其他夜晚'), other)}
      </div>
      {groupsOf(data).map((g) => (
        <Group key={g.title} title={g.title} color={g.color} columns={columns}>
          {g.list.map((c, i) => <Entry key={`${c.id}-${i}`} icon={c.imageURL} name={c.name} text={c.ability} color={g.color} images={images} />)}
        </Group>
      ))}
      {ruleGroups(data.jinxes).map((g) => (
        <Group key={g.title} title={g.title} columns={1}>
          {g.list.map((j, i) => <Entry key={i} icon={j.type !== 0 ? j.imageURL : undefined} name={j.name} text={j.description} images={images} />)}
        </Group>
      ))}
    </>
  )
}

/** 画成长图（PNG 的 data URL）：剧本名，下面是两栏的全部角色能力。和别的分享图一样永远浅色 */
export async function renderCharacterInfosImage(data: LayoutData, playName: string): Promise<string> {
  const urls = [
    ...data.playableCharacters, ...data.travelersInPlay, ...data.fabledInPlay,
    ...(data.jinxes ?? []).filter((j) => j.type !== 0), minionInfo, demonInfo,
  ].map((c) => c.imageURL).filter(Boolean)
  const images = await preloadImages(urls)
  const width = 820
  return renderToPng(
    <div style={{ ...lightVars, width, padding: '28px 28px 32px', background: '#efe8e6', color: '#2a1f21', fontFamily: 'var(--font-rounded)', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ ...rounded(28, 900), minWidth: 0 }}>{playName || t('全部角色能力')}</div>
        {playName ? <div style={{ ...rounded(14, 700), color: 'var(--muted)', flexShrink: 0 }}>{t('全部角色能力')}</div> : null}
      </div>
      <CharacterInfosBody data={data} columns={2} images={images} />
    </div>,
    width,
    '#efe8e6',
  )
}

/** 存成长图 */
export async function saveCharacterInfosImage(data: LayoutData, playName: string) {
  try {
    const dataUrl = await renderCharacterInfosImage(data, playName)
    await saveImages([{ name: timestampName(playName ? `${t('角色能力')}-${playName}` : t('角色能力')), dataUrl }])
  } catch (e) {
    console.error('Failed to render all character infos image.', e)
  }
}

/** 全部角色能力这一页：手机上一栏，iPad 上两栏。玩家页也用这一页（玩家看到的和说书人一样） */
export function CharacterInfosPage({ data, isSavingImage, onSave, onClose }: {
  data: LayoutData
  isSavingImage: boolean
  onSave: () => void
  onClose: () => void
}) {
  const compact = useCompact()
  return (
    <Page
      title={t('全部角色能力')}
      zIndex={115}
      width={900}
      onClose={onClose}
      right={<HeaderButton icon="square.and.arrow.down" label={isSavingImage ? t('存图中') : t('存图')} onClick={onSave} disabled={isSavingImage} />}
      bodyStyle={{ padding: compact ? '12px 12px calc(24px + env(safe-area-inset-bottom))' : '14px 20px 24px', gap: 14 }}
    >
      <CharacterInfosBody data={data} columns={compact ? 1 : 2} />
    </Page>
  )
}

/** 说书人页：这一局剧本的全部角色能力 */
export function AllCharacterInfos() {
  const show = useGame((s) => s.showAllCharacterInfos)
  return show ? <TownCharacterInfos /> : null
}

function TownCharacterInfos() {
  const playableCharacters = useGame((s) => s.playableCharacters)
  const travelersInPlay = useGame((s) => s.travelers)
  const fabledInPlay = useGame((s) => s.fabled)
  const jinxes = useGame((s) => s.jinxList)
  const infoOrder = useGame((s) => s.infoOrder)
  const [saving, setSaving] = useState(false)
  const save = async () => {
    setSaving(true)
    const s = game()
    await saveCharacterInfosImage({ playableCharacters: s.playableCharacters, travelersInPlay: s.travelers, fabledInPlay: s.fabled, jinxes: s.jinxList, infoOrder: s.infoOrder }, s.playName)
    setSaving(false)
  }
  return (
    <CharacterInfosPage
      data={{ playableCharacters, travelersInPlay, fabledInPlay, jinxes, infoOrder }}
      isSavingImage={saving}
      onSave={() => { void save() }}
      onClose={() => setGame({ showAllCharacterInfos: false })}
    />
  )
}
