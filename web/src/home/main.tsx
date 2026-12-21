// 主网站的入口：该去别的页面的先去（launch.ts），不然英文界面先下载英文字典，再加载界面（boot.tsx）
import '../index.css'
import { loadDictionary } from '../i18n'
import { installErrorReport } from '../errorReport'
import { installAppShims } from '../native'
import { launchTarget } from './launch'

// 出错时告诉站长（先装上，后面的程序文件下载不下来也能报）
installErrorReport()
// App 里分享、存图、常亮换成原生的（native.ts）
installAppShims()

const to = launchTarget(location.pathname, location.search)
if (to) location.replace(to)
else {
  // 从主屏幕打开、留在首页的：去掉参数，之后刷新、从别的页面返回不再自动跳走
  if (new URLSearchParams(location.search).has('app')) history.replaceState(null, '', location.pathname)
  void loadDictionary().catch(() => {}).then(() => import('./boot'))
}
