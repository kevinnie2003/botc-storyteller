// 首页标题上方的 logo（和主屏幕图标同一张图）。说书人页、玩家页各用自己的图标
// 加载时的那个 logo 写在 index.html、online/index.html 里（JS 还没下载好时显示）

/** hideShort：屏幕矮（比如横着的手机）时不显示，免得挤到按钮 */
export function AppLogo({ size, player = false, hideShort = false }: { size: number; player?: boolean; hideShort?: boolean }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}${player ? 'online/' : ''}icon-192.png`}
      alt=""
      width={size}
      height={size}
      draggable={false}
      className={hideShort ? 'app-logo-short-hide' : undefined}
      style={{
        display: 'block', flexShrink: 0, borderRadius: Math.round(size * 0.24),
        border: '3px solid var(--ink)', boxSizing: 'border-box', userSelect: 'none',
      }}
    />
  )
}
