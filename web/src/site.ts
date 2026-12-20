// 各个页面在网站里的位置。同一份代码打包两次（vite.config.ts）：
// - 新网站 tridentbotc.com：/ 是主网站，魔典 /grimoire/，联机 /online/，剧本工坊 /maker/
// - 旧网站（GitHub Pages）：没有主网站的入口页，魔典就在根目录，联机、剧本工坊在下面的 online/、maker/
const base = import.meta.env.BASE_URL

/** 旧网站：打包时设了 OLD_SITE=1 */
const OLD_SITE = import.meta.env.VITE_OLD_SITE === '1'

/** 说书人魔典，带斜杠 */
export const GRIMOIRE = OLD_SITE ? base : `${base}grimoire/`
/** 三叉戟联机（玩家页），带斜杠 */
export const ONLINE = `${base}online/`
/** 剧本工坊，带斜杠 */
export const MAKER = `${base}maker/`

/** 分享图底下写的网址 */
export const SITE = OLD_SITE ? 'kevinnie2003.github.io/botc-storyteller' : 'tridentbotc.com'

/** 现在这一页放图标、manifest 的目录 */
export const hereDir = () => [ONLINE, MAKER].find((p) => location.pathname.startsWith(p)) ?? GRIMOIRE
/** 现在这一页自己的彩色图标 */
export const appIcon = () => `${hereDir()}icon-192.png`
