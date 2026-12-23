// 对局、剧本里点开一个角色：盖一页写着他的资料。能力照这份剧本写的，标记、相克从角色大全里找
import { useState } from 'react'
import type { CatalogRole } from '../game/roleCatalog'
import { useBackLayer } from '../ui/backLayer'
import { Page } from '../ui/Page'
import { t } from '../i18n'
import { RoleBody } from './RoleBody'

export function RoleSheet({ role, zIndex, onClose }: { role: CatalogRole; zIndex: number; onClose: () => void }) {
  const [path, setPath] = useState([role])
  const shown = path[path.length - 1]
  // 滑动返回退到上一个角色，退完了才关
  useBackLayer(true, () => { if (path.length > 1) setPath(path.slice(0, -1)); else onClose() })
  return (
    <Page title={t('角色')} onClose={onClose} zIndex={zIndex} width={620} bodyStyle={{ padding: '6px 14px calc(24px + env(safe-area-inset-bottom))', gap: 12 }}>
      <RoleBody role={shown} onRole={(r) => setPath([...path, r])} />
    </Page>
  )
}
