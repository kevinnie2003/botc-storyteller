// 说书人页的入口：英文界面先下载英文字典，再加载界面（boot.tsx），模块顶层的 t() 才是英文
import './index.css'
import { loadDictionary } from './i18n'
import { MAKER } from './site'

// 剧本工坊以前在这一页里（?maker），现在是单独的页面
if (new URLSearchParams(location.search).has('maker')) location.replace(MAKER)
else void loadDictionary().catch(() => {}).then(() => import('./boot'))
