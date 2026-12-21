// 主网站（index.html）的界面，main.tsx 先下载好英文字典再加载这里
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CrashScreen } from '../ui/CrashScreen'
import { refreshAccount, useAccount } from '../net/account'
import { cachePage } from '../offline'
import { HOME } from '../site'
import { quietly } from '../errorReport'
import { t } from '../i18n'
import { HomeApp } from './HomeApp'
import './install'

document.title = t('三叉戟·血染钟楼万能工具')
void refreshAccount()
cachePage(HOME)

// 登录着的话存档也在这里和账号同步（和魔典、剧本工坊一样），等页面画好、空闲了再下载
let syncing = false
const startSync = () => {
  if (syncing || !useAccount.getState().token) return
  syncing = true
  window.setTimeout(() => { void quietly(() => import('../game/cloudSync')).then((m) => m.startCloudSync(), () => {}) }, 1500)
}
startSync()
useAccount.subscribe(startSync)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashScreen><HomeApp /></CrashScreen>
  </StrictMode>,
)
