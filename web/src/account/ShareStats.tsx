// 账号页“我的战绩”旁边的“分享”：画一张战绩分享图（StatsPoster），弹出来预览，可以保存到相册或者分享出去。
// 手机、iPad 上用系统分享（里面有“存储图像”），电脑上下载；画图的代码点了才加载
import { useEffect, useState } from 'react'
import { Share2 } from 'lucide-react'
import { useAccount } from '../net/account'
import { Sheet } from '../ui/Sheet'
import { rounded, STChoice, STPageHeader } from '../ui/kit'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'
import { shareFiles } from '../ui/shareFiles'
import type { PlayStats } from './stats'
import type { Achievement } from './achievements'

const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export function ShareStatsButton({ s, list, style }: { s: PlayStats; list: Achievement[]; style: React.CSSProperties }) {
  const user = useAccount((x) => x.user)
  const [busy, setBusy] = useState(false)
  const [image, setImage] = useState<Blob | null>(null)
  const make = async () => {
    if (!user || busy) return
    setBusy(true)
    try {
      const { renderStatsPoster } = await import('./StatsPoster')
      const blob = await renderStatsPoster(user, s, list)
      if (blob) setImage(blob)
      else showAlert({ title: t('没有画出来'), message: t('请再试一次。'), buttons: [{ label: t('好') }] })
    } catch {
      showAlert({ title: t('没有画出来'), message: t('请再试一次。'), buttons: [{ label: t('好') }] })
    }
    setBusy(false)
  }
  return (
    <>
      <button style={style} disabled={busy} onClick={() => { void make() }}>
        <Share2 size={14} strokeWidth={2.4} />{busy ? t('正在画…') : t('分享')}
      </button>
      <Sheet open={!!image} onClose={() => setImage(null)} width="min(calc(100vw - 48px), 560px)">
        {image && user ? <ImagePreview image={image} name={t('{name}的战绩.png', { name: user.username })} title={t('战绩分享图')} shareTitle={t('我的战绩')} onClose={() => setImage(null)} /> : null}
      </Sheet>
    </>
  )
}

/** 画好的图：预览，保存到相册（手机上是系统分享）、分享（不能分享文件就复制或下载）。说书人结算图也用 */
export function ImagePreview({ image, name, title, shareTitle, onPost, onClose }: { image: Blob; name: string; title: string; shareTitle: string; /** 有就多一个“发到社区” */ onPost?: () => void; onClose: () => void }) {
  const [url, setURL] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    const u = URL.createObjectURL(image)
    setURL(u)
    return () => URL.revokeObjectURL(u)
  }, [image])
  const file = () => new File([image], name, { type: 'image/png' })
  /** 保存：能调系统分享的设备（手机、iPad）弹出分享，里面有“存储图像”；电脑上直接下载 */
  const save = async () => {
    const f = file()
    if (navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [f] })) {
      const r = await shareFiles([f])
      if (r === 'shared') setMessage(t('已保存到相册'))
      else if (r === 'blocked') setMessage(t('系统分享没有反应，可以长按图片存到相册'))
      return
    }
    download(image, name)
    setMessage(t('已保存图片'))
  }
  const share = async () => {
    const f = file()
    if (navigator.canShare?.({ files: [f] })) {
      if (await shareFiles([f], shareTitle) === 'blocked') setMessage(t('系统分享没有反应，可以长按图片存到相册'))
      return
    }
    // 不能分享文件的浏览器：复制到剪贴板，再不行就下载
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
      setMessage(t('已复制图片，可以粘贴发送'))
    } catch {
      download(image, name)
      setMessage(t('已保存图片'))
    }
  }
  return (
    <div style={{ flex: 1, minHeight: 0, padding: '16px 18px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <STPageHeader title={title} onClose={onClose} />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <STChoice selected onClick={() => { void save() }}><span style={rounded(16, 800)}>{t('保存到相册')}</span></STChoice>
        <STChoice selected={false} onClick={() => { void share() }}><span style={rounded(16, 800)}>{t('分享')}</span></STChoice>
        {onPost ? <STChoice selected={false} onClick={onPost}><span style={rounded(16, 800)}>{t('发到社区')}</span></STChoice> : null}
        {message ? <span style={{ ...rounded(14, 700), color: dim(60) }}>{message}</span> : null}
      </div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingBottom: 18 }}>
        {url ? <img src={url} alt={title} style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 14, border: '1px solid var(--line)' }} /> : null}
      </div>
    </div>
  )
}
