// 全部角色能力：上面是首夜、其他夜晚的顺序（一排图标），下面每类角色一组，最后是特殊规则和相克规则。
// 说书人页、玩家页、剧本库的预览、存成的长图都用同一份内容（CharacterInfosBody），宽的地方排两栏
import { useState } from 'react'
import { charactersToScript } from '../maker/convert'
import type { Character, Jinx, OrderInfo } from '../game/types'
import type { CatalogRole } from '../game/roleCatalog'
import { setGame, useGame } from '../game/store'
import { demonInfo, minionInfo } from '../game/builtins'
import { defaultInfoOrder } from '../game/nightOrder'
import { teamInk } from '../game/teams'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { HeaderButton } from '../mobile/MobilePage'
import { Page } from '../ui/Page'
import { useBackLayer } from '../ui/backLayer'
import { lazyPart } from '../ui/lazyPart'
import { t } from '../i18n'


/** 剧本图（经典样式，剧本工坊里的那一份），点了才下载 */
const ScriptSheetPage = lazyPart(() => import('../maker/SheetTab').then((m) => m.ScriptSheetPage))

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
  if (!images) return <CachedImage url={url} size={size} disc />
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

/** 首夜、其他夜晚要唤醒的角色，按顺序排好（首夜带上“所有爪牙”“恶魔”两行信息）。剧本的传奇、奇遇角色写了夜晚顺序的也在里面 */
function nightOrders(playable: Character[], fabled: Character[], infoOrder = defaultInfoOrder(playable)) {
  const wakes = (first: boolean): OrderInfo[] => [...playable.filter((c) => c.team !== 'fabled' && c.team !== 'traveler'), ...fabled].flatMap((c, i) => {
    const order = first ? c.firstNightOrder : c.otherNightOrder
    if (!order) return []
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

/** 一行：图标、名字、说明。有 onClick 的能点开看这个角色的资料 */
function Entry({ icon, name, text, color, images, onClick }: { icon?: string; name: string; text: string; color?: string; images: Images; onClick?: () => void }) {
  const Row = onClick ? 'button' : 'div'
  return (
    <Row onClick={onClick} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0', breakInside: 'avoid', textAlign: 'left', color: 'inherit' }}>
      {icon ? <Icon url={icon} size={40} images={images} /> : <div style={{ width: 40, flexShrink: 0 }} />}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ ...rounded(17, 800), color, lineHeight: 1.25 }}>{name}</div>
        <div style={{ ...rounded(15, 600), lineHeight: 1.45, wordBreak: 'break-word', whiteSpace: 'pre-line' }}>{text}</div>
      </div>
    </Row>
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

/** 点开一个角色看的资料（和角色大全里的一样），点了才下载 */
const RoleSheet = lazyPart(() => import('../roles/RoleSheet').then((m) => m.RoleSheet))

/** 换成角色大全的格式：能力、夜晚提示照这份剧本写的 */
const asRole = (c: Character): CatalogRole => ({
  name: c.name, team: c.team, ability: c.ability, image: c.imageURL, uses: 0,
  ...(c.firstNightOrder ? { first: 1, firstNightReminder: c.firstNightReminder } : {}), ...(c.otherNightOrder ? { other: 1, otherNightReminder: c.otherNightReminder } : {}),
})

/** 全部角色能力的内容，点一个角色看他的资料。columns：角色排几栏；images：存图时传先下载好的图标 */
export function CharacterInfosBody({ data, columns = 1, images }: { data: LayoutData; columns?: number; images?: Images }) {
  const [open, setOpen] = useState<CatalogRole | null>(null)
  const { first, other } = nightOrders(data.playableCharacters, data.fabledInPlay, data.infoOrder)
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
        {orderRow(t('首夜'), first)}
        {orderRow(t('其他夜晚'), other)}
      </div>
      {groupsOf(data).map((g) => (
        <Group key={g.title} title={g.title} color={g.color} columns={columns}>
          {g.list.map((c, i) => <Entry key={`${c.id}-${i}`} icon={c.imageURL} name={c.name} text={c.ability} color={g.color} images={images} onClick={images ? undefined : () => setOpen(asRole(c))} />)}
        </Group>
      ))}
      {ruleGroups(data.jinxes).map((g) => (
        <Group key={g.title} title={g.title} columns={1}>
          {g.list.map((j, i) => <Entry key={i} icon={j.type !== 0 ? j.imageURL : undefined} name={j.name} text={j.description} images={images} />)}
        </Group>
      ))}
      {open ? <RoleSheet role={open} zIndex={1020} onClose={() => setOpen(null)} /> : null}
    </>
  )
}

/** 全部角色能力这一页：手机上一栏，iPad 上两栏。玩家页也用这一页（玩家看到的和说书人一样） */
export function CharacterInfosPage({ data, name, author, onClose }: {
  data: LayoutData
  /** 剧本名、作者：画剧本图用 */
  name: string
  author?: string
  onClose: () => void
}) {
  const compact = useCompact()
  const [sheet, setSheet] = useState(false)
  useBackLayer(sheet, () => setSheet(false))
  return (
    <>
      <Page
        title={t('全部角色能力')}
        zIndex={115}
        width={900}
        onClose={onClose}
        right={<HeaderButton icon="photo" label={t('剧本图')} onClick={() => setSheet(true)} />}
        bodyStyle={{ padding: compact ? '12px 12px calc(24px + env(safe-area-inset-bottom))' : '14px 20px 24px', gap: 14 }}
      >
        <CharacterInfosBody data={data} columns={compact ? 1 : 2} />
      </Page>
      {sheet ? (
        <ScriptSheetPage zIndex={125} onClose={() => setSheet(false)}
          items={charactersToScript([...data.playableCharacters.filter((c) => c.team !== 'traveler'), ...data.travelersInPlay, ...data.fabledInPlay], data.jinxes ?? [], data.infoOrder, name, author)} />
      ) : null}
    </>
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
  const playName = useGame((s) => s.playName)
  const playAuthor = useGame((s) => s.playAuthor)
  return (
    <CharacterInfosPage
      data={{ playableCharacters, travelersInPlay, fabledInPlay, jinxes, infoOrder }}
      name={playName}
      author={playAuthor}
      onClose={() => setGame({ showAllCharacterInfos: false })}
    />
  )
}
