// 剧本里直接嵌着的角色小图（data: 开头）怎么到玩家手机：不放进联机消息（一条有长度上限，每次重连还要重发），
// 说书人单独传一次（POST /rooms/<房间号>/icons），房间信息里带编号（RoomInfo.icons），玩家手机看到新编号就取一次，
// 收到的剧本、角色牌、魔典、夜晚顺序里图标空着的，按角色名补上。太大的不传，玩家手机上显示问号。
// 纯函数，测试在 icons.test.ts
import { playIcon } from './playDetail'

export type IconMap = Record<string, string>
/** 一个剧本最多传几张、一共多少字（中转按这个收） */
export const MAX_ICONS = 100
export const MAX_ICONS_TEXT = 1_000_000

/** 要传的小图：角色名 → 图片。网址不用传，玩家手机自己下载 */
export function embeddedIcons(roles: { name: string; imageURL: string }[]): IconMap {
  const out: IconMap = {}
  let count = 0, total = 0
  for (const { name, imageURL } of roles) {
    if (!name || Object.hasOwn(out, name) || !imageURL.startsWith('data:') || !playIcon(imageURL)) continue
    if (count + 1 > MAX_ICONS || total + imageURL.length + name.length + 10 > MAX_ICONS_TEXT) break
    out[name] = imageURL
    count += 1
    total += imageURL.length + name.length + 10
  }
  return out
}

/** 这些图的编号：图变了就变；一张都没有是空字符串 */
export function iconsKey(icons: IconMap): string {
  const list = Object.entries(icons)
  if (!list.length) return ''
  let h = 5381
  for (const [name, url] of list) for (const ch of `${name}|${url}|`) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0
  return `${list.length}-${h.toString(36)}`
}

/** 图标空着的角色（name 或 characterName 认）补上小图，别的原样；收到的数据不改，返回新的一份 */
export function fillIcons<T>(value: T, icons: IconMap): T {
  if (!value || typeof value !== 'object' || !Object.keys(icons).length) return value
  if (Array.isArray(value)) return value.map((v) => fillIcons(v, icons)) as T
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value)) out[k] = fillIcons(v, icons)
  const name = out.name ?? out.characterName
  if (out.imageURL === '' && typeof name === 'string' && Object.hasOwn(icons, name)) out.imageURL = icons[name]
  return out as T
}
