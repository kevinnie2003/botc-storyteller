// 说书人页的入口：没有要开的剧本、没带完的局就去主网站（home/launch.ts）；英文界面先下载英文字典，再加载界面（boot.tsx），模块顶层的 t() 才是英文
import './index.css'
import { loadDictionary } from './i18n'
import { installErrorReport } from './errorReport'
import { installAppShims } from './native'
import { grimoireTarget } from './home/launch'

// 出错时告诉站长（先装上，后面的程序文件下载不下来也能报）
installErrorReport()
// App 里分享、存图、常亮换成原生的（native.ts）
installAppShims()

const to = grimoireTarget(location.search)
if (to) location.replace(to)
else void loadDictionary().catch(() => {}).then(() => import('./boot'))
