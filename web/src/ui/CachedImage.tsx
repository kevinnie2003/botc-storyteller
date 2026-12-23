// 角色图标。图片按原图比例缩放，加载不出来时显示问号。
// 集石的图标自动换成它服务器上的小图（iconThumb.ts），取不到再用原图
import { useState } from 'react'
import { iconFor, iconFull } from './iconThumb'
import { SFIcon } from './SFIcon'

export function CachedImage({ url, size, style, grayscale, disc, fallback }: {
  url: string
  size: number
  style?: React.CSSProperties
  grayscale?: boolean
  /** 直接放在页面底色上的图标：深色下垫一个浅色圆底，投毒者、小恶魔这类暗红的才看得清（样子在 index.css 的 .icon-disc） */
  disc?: boolean
  /** 没有图标、打不开时显示的，不写是一个问号 */
  fallback?: React.ReactNode
}) {
  // 记的是哪个网址取不到：换了角色就重新试
  const [noThumb, setNoThumb] = useState('')
  const [failed, setFailed] = useState('')
  // 还没下载完：垫一个浅色圆底，看得出这里有个图标（图床慢时以前是空的）。先等一小会儿，存过的图标不会闪一下
  const [loaded, setLoaded] = useState('')
  const src = noThumb === url ? iconFull(url) : iconFor(url, size)
  const box: React.CSSProperties = { width: size, height: size, flexShrink: 0, ...style }
  if (!url || failed === url) {
    if (fallback) return <>{fallback}</>
    return (
      // 占位的问号撑满整个框。自己带浅色圆底、深灰的字：座位的圆底深浅色下都是浅的，跟着前景色的话深色下看不见
      <div style={{ ...box, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', background: 'var(--disc)', color: '#8c7f7b' }}>
        <SFIcon name="questionmark.circle" size={size} />
      </div>
    )
  }
  const img = (
    <img
      src={src}
      alt=""
      draggable={false}
      referrerPolicy="no-referrer"
      loading="lazy"
      onLoad={() => setLoaded(url)}
      onError={() => { if (src !== iconFull(url)) setNoThumb(url); else setFailed(url) }}
      // 块级显示：放在普通 div 里时不会因为基线在下面多出几像素
      className={loaded === url ? undefined : 'icon-wait'}
      style={{ display: 'block', ...box, objectFit: 'contain', filter: grayscale ? 'grayscale(1)' : undefined, pointerEvents: 'none' }}
    />
  )
  return disc ? <span className="icon-disc" style={{ display: 'block', flexShrink: 0, borderRadius: '50%' }}>{img}</span> : img
}
