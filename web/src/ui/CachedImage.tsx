// 角色图标，对应 iPad 版 CachedImageView。图片按原图比例缩放，加载不出来时显示问号。
// 集石的图标自动换成它服务器上的小图（iconThumb.ts），取不到再用原图
import { useState } from 'react'
import { iconFor, iconFull } from './iconThumb'
import { SFIcon } from './SFIcon'

export function CachedImage({ url, size, style, grayscale }: {
  url: string
  size: number
  style?: React.CSSProperties
  grayscale?: boolean
}) {
  // 记的是哪个网址取不到：换了角色就重新试
  const [noThumb, setNoThumb] = useState('')
  const [failed, setFailed] = useState('')
  const src = noThumb === url ? iconFull(url) : iconFor(url, size)
  const box: React.CSSProperties = { width: size, height: size, flexShrink: 0, ...style }
  if (!url || failed === url) {
    return (
      // iPad 版的占位图是 resizable 的 questionmark.circle，撑满整个框，颜色就是前景色
      <div style={{ ...box, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <SFIcon name="questionmark.circle" size={size} />
      </div>
    )
  }
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => { if (src !== iconFull(url)) setNoThumb(url); else setFailed(url) }}
      // 块级显示：放在普通 div 里时不会因为基线在下面多出几像素
      style={{ display: 'block', ...box, objectFit: 'contain', filter: grayscale ? 'grayscale(1)' : undefined, pointerEvents: 'none' }}
    />
  )
}
