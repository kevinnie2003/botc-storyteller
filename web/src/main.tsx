import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { refreshAccount } from './net/account'
import { startCloudSync } from './game/cloudSync'
import { t } from './i18n'

document.title = t('说书人')

// 登录了账号的话：确认登录还有效，存档开始和云端同步
void refreshAccount()
startCloudSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
