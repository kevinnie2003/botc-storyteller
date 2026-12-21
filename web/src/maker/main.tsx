// 剧本工坊的入口：英文界面先下载英文字典，再加载界面（boot.tsx）
import '../index.css'
import { installErrorReport } from '../errorReport'
import { installAppShims } from '../native'
import { loadDictionary } from '../i18n'

// 出错时告诉站长（先装上，后面的程序文件下载不下来也能报）
installErrorReport()
// App 里分享、存图、常亮换成原生的（native.ts）
installAppShims()

void loadDictionary().catch(() => {}).then(() => import('./boot'))
