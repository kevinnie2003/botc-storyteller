// 发出去了、还没等到中转回音的消息：聊天最下面先显示成虚线框的气泡，写着“发送中…”，送到了换成正常的气泡（2026-12-22）。
// 说书人的私信、群聊、旁观聊天，玩家的群聊、旁观聊天都用它；玩家的私信页自己有一份一样的
import { rounded } from '../ui/kit'
import { t } from '../i18n'

export function SendingBubbles({ list }: { list: { id: string; text: string }[] }) {
  return list.map((m) => (
    <div key={m.id} style={{ alignSelf: 'flex-end', maxWidth: '85%', display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end' }}>
      <span className="selectable-text" style={{
        ...rounded(16, 700), padding: '8px 12px', borderRadius: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.35,
        border: '1.5px dashed var(--muted)', color: 'var(--ink)',
      }}>{m.text}</span>
      <span style={{ ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{t('发送中…')}</span>
    </div>
  ))
}
