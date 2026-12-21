// 各个页面在网站里的位置：/ 是主网站（首页、剧本库、社区、我的），魔典 /grimoire/，联机 /online/，剧本工坊 /maker/。
// 旧网址（GitHub Pages）只剩跳转页，在仓库的 old-site/
import { isApp } from './native'

const base = import.meta.env.BASE_URL

/** 主网站的首页 */
export const HOME = base
/** 说书人魔典，带斜杠 */
export const GRIMOIRE = `${base}grimoire/`
/** 三叉戟联机（玩家页），带斜杠 */
export const ONLINE = `${base}online/`
/** 剧本工坊，带斜杠 */
export const MAKER = `${base}maker/`
/** 血染钟楼新手规则（主网站里的一页），带斜杠 */
export const RULES = `${base}rules/`

/** 分享图底下写的网址 */
export const SITE = 'tridentbotc.com'

/** 全站的图标（源文件 docs/icon/h-site.svg） */
export const APP_ICON = `${base}icon-192.png`

/** 发给别人的链接（房间、好友、剧本、帖子）。App 里页面的地址（capacitor://localhost 这类）别人打不开，换成网站的 */
export const shareURL = (path: string): string => new URL(path, isApp() ? `https://${SITE}/` : location.href).href
