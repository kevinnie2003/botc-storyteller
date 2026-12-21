// 剧本一栏最上面：用自己的剧本开局（导入 JSON、拍剧本图让 AI 做），或者去剧本工坊做一份。以前在魔典的首页
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { AI_ON } from '../ai/enabled'
import { playInGrimoire } from '../game/handoff'
import { useAccount } from '../net/account'
import { askLogin } from '../screens/askLogin'
import { MAKER } from '../site'
import { showAlert } from '../ui/Alert'
import { HomeTile } from '../ui/HomeKit'
import { t } from '../i18n'

const AIScriptImport = lazy(() => import('../ai/AIScriptImport').then((m) => ({ default: m.AIScriptImport })))
const LibraryView = lazy(() => import('../screens/LibraryView').then((m) => ({ default: m.LibraryView })))

type Items = Record<string, unknown>[]

async function readJSON(file: File) {
  const fail = (message: string) => showAlert({ title: t('读不了这个剧本'), message, buttons: [{ label: t('好') }] })
  let text: string
  try { text = await file.text() } catch { fail(t('文件没有读出来。如果存在网盘里，先把它下载到手机上再试。')); return }
  // 连着英文官方角色库，导入时才下载
  const { parseScriptJSON } = await import('../game/parseScript')
  const parsed = parseScriptJSON(text)
  if ('error' in parsed) fail(parsed.error)
  else await playInGrimoire(parsed.items)
}

export function OwnScripts({ onImage }: { onImage: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 18 }}>
      <HomeTile icon="doc" title={t('导入剧本')} sub={t('JSON 文件')} onClick={() => { if (file.current) { file.current.value = ''; file.current.click() } }} />
      {AI_ON ? <HomeTile icon="photo" title={t('图片生成')} sub={t('拍一张剧本图')} onClick={onImage} /> : null}
      <HomeTile icon="pencil" title={t('剧本工坊')} sub={t('自己做剧本')} onClick={() => { location.href = MAKER }} />
      <input ref={file} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void readJSON(f) }} />
    </div>
  )
}

/** 图片生成剧本的面板。生成时关掉、换到别的栏照样在跑，所以放在主网站最外层，打开过就一直挂着 */
export function ImageScript({ open, onOpen, onClose, onLogin }: { open: boolean; onOpen: () => void; onClose: () => void; onLogin: () => void }) {
  const [used, setUsed] = useState(open)
  // 从这里打开的剧本库：看库里现成的那份，或者上传做好的；关掉回到图片生成剧本
  const [library, setLibrary] = useState<{ id: string; upload?: Items } | null>(null)
  useEffect(() => { if (open) setUsed(true) }, [open])
  const toLibrary = (v: { id: string; upload?: Items }) => { onClose(); setLibrary(v) }
  const login = () => { onClose(); setLibrary(null); onLogin() }
  if (!used || !AI_ON) return null
  return (
    <Suspense fallback={null}>
      <AIScriptImport
        open={open} onClose={onClose} onEnter={(items) => { void playInGrimoire(items) }} onLibrary={(id) => toLibrary({ id })}
        onUpload={(upload) => { if (useAccount.getState().user) toLibrary({ id: '', upload }); else askLogin(login) }}
      />
      {library ? (
        <LibraryView
          open openId={library.id} upload={library.upload} onClose={() => { setLibrary(null); onOpen() }} onLogin={login}
          onUse={(items) => { void import('../ai/imageImport').then((m) => m.resetImport()); void playInGrimoire(items) }}
        />
      ) : null}
    </Suspense>
  )
}
