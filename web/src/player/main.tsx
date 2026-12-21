// 玩家联机页的入口：没带房间号、也不在哪个房间里就去主网站（home/launch.ts）；英文界面先下载英文字典，再加载界面（boot.tsx）
import '../index.css'
import { loadDictionary } from '../i18n'
import { onlineTarget } from '../home/launch'
import { swapToMemoryStorage } from '../net/memoryStorage'
import { installErrorReport } from '../errorReport'
import { installAppShims } from '../native'
import { HOME } from '../site'

// 出错时告诉站长（先装上，后面的程序文件下载不下来也能报）
installErrorReport()
// App 里分享、存图、常亮换成原生的（native.ts）
installAppShims()

// 新手教程的演示房间：这一页的 localStorage 换成内存里的一份，演示里入座、写笔记都不会动到真的
const demo = new URLSearchParams(location.search).has('tutorial')
const to = demo ? (swapToMemoryStorage() ? '' : HOME) : onlineTarget(location.search)
if (to) location.replace(to)
else void loadDictionary().catch(() => {}).then(() => import('./boot'))
