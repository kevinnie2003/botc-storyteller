// 英文官方角色库换成角色总表的格式：英文界面的剧本工坊挑角色、角色大全用
import { officialDemonInfo, officialMinionInfo, officialRoles } from './officialRoles'
import { firstNightZones, otherNightSpots, type CatalogRole } from './roleCatalog'

export function englishOfficial(): CatalogRole[] {
  const firsts = officialRoles.filter((r) => r.firstNight > 0), others = officialRoles.filter((r) => r.otherNight > 0)
  const fz = firstNightZones(firsts.map((r) => r.firstNight), [officialMinionInfo, officialDemonInfo])
  const oz = otherNightSpots(others.map((r) => r.otherNight))
  return officialRoles.map((r) => ({
    name: r.name, team: r.team, ability: r.ability, image: r.image, id: r.id, uses: 0,
    ...(r.reminders.length ? { reminders: r.reminders } : {}), ...(r.remindersGlobal.length ? { remindersGlobal: r.remindersGlobal } : {}),
    ...(r.firstNight > 0 ? { first: fz[firsts.indexOf(r)], firstNightReminder: r.firstNightReminder } : {}),
    ...(r.otherNight > 0 ? { other: oz[others.indexOf(r)], otherNightReminder: r.otherNightReminder } : {}),
    ...(r.setup ? { setup: true as const } : {}),
  }))
}
