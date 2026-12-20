// 说书人页的界面（main.tsx 先下载好英文字典再加载这里）
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { refreshAccount } from './net/account'
import { startCloudSync } from './game/cloudSync'
import { setupPWA } from './pwa'
import { t } from './i18n'

document.title = t('说书人')

// 登录了账号的话：确认登录还有效，存档开始和云端同步
void refreshAccount()
startCloudSync()
setupPWA()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
