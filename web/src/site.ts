// 各个页面在网站里的位置：/ 是主网站的入口页，魔典 /grimoire/，联机 /online/，剧本工坊 /maker/。
// 旧网址（GitHub Pages）只剩跳转页，在仓库的 old-site/
const base = import.meta.env.BASE_URL

/** 说书人魔典，带斜杠 */
export const GRIMOIRE = `${base}grimoire/`
/** 三叉戟联机（玩家页），带斜杠 */
export const ONLINE = `${base}online/`
/** 剧本工坊，带斜杠 */
export const MAKER = `${base}maker/`

/** 分享图底下写的网址 */
export const SITE = 'tridentbotc.com'

/** 现在这一页放图标、manifest 的目录 */
export const hereDir = () => [ONLINE, MAKER].find((p) => location.pathname.startsWith(p)) ?? GRIMOIRE
/** 现在这一页自己的彩色图标 */
export const appIcon = () => `${hereDir()}icon-192.png`
