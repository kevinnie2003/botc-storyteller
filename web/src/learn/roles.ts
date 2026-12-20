// 规则教程用的角色：从魔典的演示剧本《暗流涌动》里取名字、能力和图标（英文界面用官方的 Trouble Brewing，从英文官方角色库补全）。
// 按官方编号认（中文剧本的编号是集石的，用图标文件名换成官方编号，比如 fortune_teller → fortuneteller）
import { useEffect, useState } from 'react'
import { isEnglish } from '../i18n'
import { GRIMOIRE } from '../site'

export interface LearnRole { name: string; ability: string; image: string; team: string }
export type RoleMap = Record<string, LearnRole>

let loading: Promise<RoleMap> | null = null

async function load(): Promise<RoleMap> {
  const res = await fetch(`${GRIMOIRE}${isEnglish ? 'demo-trouble-brewing-en.json' : 'demo-trouble-brewing.json'}`)
  if (!res.ok) throw new Error(String(res.status))
  let items = (await res.json()) as unknown[]
  if (isEnglish) items = (await import('../game/officialRoles')).expandOfficialRoles(items).items
  const map: RoleMap = {}
  for (const raw of items) {
    const c = raw as Partial<LearnRole> & { id?: string }
    if (!c || typeof c !== 'object' || c.id === '_meta' || typeof c.name !== 'string') continue
    const stem = /\/([a-z_]+)\.png/i.exec(c.image ?? '')?.[1]
    const key = (isEnglish ? c.id ?? '' : stem ?? c.id ?? '').replace(/_/g, '').toLowerCase()
    if (key) map[key] = { name: c.name, ability: c.ability ?? '', image: c.image ?? '', team: c.team ?? '' }
  }
  return map
}

/** 读不到（断网）时是空的，页面上只写文字 */
export function useRoles(): RoleMap {
  const [roles, setRoles] = useState<RoleMap>({})
  useEffect(() => {
    let live = true
    ;(loading ??= load().catch((e) => { loading = null; throw e })).then((m) => { if (live) setRoles(m) }, () => {})
    return () => { live = false }
  }, [])
  return roles
}
