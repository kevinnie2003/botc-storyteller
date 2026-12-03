// 说书人页的入口：英文界面先下载英文字典，再加载界面（boot.tsx），模块顶层的 t() 才是英文
import './index.css'
import { loadDictionary } from './i18n'

void loadDictionary().catch(() => {}).then(() => import('./boot'))
