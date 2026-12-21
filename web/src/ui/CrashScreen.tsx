// 整个页面画不出来时（某个界面出了错）：以前是一片空白，现在写“页面出错了”，能刷新、回首页；出的错报给站长（errorReport.ts）。
// 是网不好、点开的那部分没下载下来的，写“没下载下来”，点“再试一次”先看网通不通，通了才刷新，免得刷出一个空白页
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { isDownloadError, reportError } from '../errorReport'
import { HOME } from '../site'
import { t } from '../i18n'

export class CrashScreen extends Component<{ children: ReactNode }, { crashed: boolean; download: boolean; note: string }> {
  state = { crashed: false, download: false, note: '' }
  static getDerivedStateFromError(err: unknown) { return { crashed: true, download: isDownloadError(err) } }
  componentDidCatch(err: unknown, info: ErrorInfo) { reportError(err, info.componentStack?.split('\n').slice(0, 8).join('\n') ?? '') }
  retry = async () => {
    this.setState({ note: t('正在连接…') })
    try {
      await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' })
      location.reload()
    } catch { this.setState({ note: t('连接失败，等一会再试') }) }
  }
  render() {
    if (!this.state.crashed) return this.props.children
    const button: React.CSSProperties = { font: '800 16px ui-rounded, system-ui, sans-serif', height: 48, minWidth: 160, padding: '0 24px', borderRadius: 14, border: 'none', justifyContent: 'center' }
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center', background: 'var(--mainbg)', color: 'var(--ink)', fontFamily: 'ui-rounded, system-ui, sans-serif' }}>
        <div style={{ fontSize: 22, fontWeight: 900 }}>{this.state.download ? t('没下载下来') : t('页面出错了')}</div>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--muted)', maxWidth: 320, lineHeight: 1.5 }}>{this.state.note || (this.state.download ? t('网络不太好。存档和房间都还在，再试一次就好。') : t('存档和房间都还在，刷新一下就好。'))}</div>
        <button onClick={() => { if (this.state.download) void this.retry(); else location.reload() }} style={{ ...button, background: 'var(--accent)', color: 'var(--accentInk)' }}>{this.state.download ? t('再试一次') : t('刷新')}</button>
        <a href={HOME} style={{ ...button, display: 'flex', alignItems: 'center', background: 'var(--panel2)', color: 'var(--ink)', textDecoration: 'none' }}>{t('回到首页')}</a>
      </div>
    )
  }
}
