// 多行输入框，但不是 <textarea>：iPhone 的 Safari 会给表单输入框加“自动填充联系人”，
// 而且不听 autocomplete="off"。可编辑的 div 不算表单输入框，就不会出现
import { useEffect, useRef } from 'react'

export function PlainTextArea({ value, onChange, placeholder, style, maxLength, autoFocus }: {
  value: string
  onChange: (text: string) => void
  placeholder?: string
  style?: React.CSSProperties
  maxLength?: number
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  // 外面改了内容（比如清空、发送后）才写回去；自己打字时不动，免得光标跳走
  useEffect(() => {
    const el = ref.current
    if (el && el.innerText !== value) el.innerText = value
  }, [value])
  useEffect(() => { if (autoFocus) ref.current?.focus() }, [autoFocus])
  const read = () => {
    const el = ref.current
    if (!el) return
    let text = el.innerText.replace(/ /g, ' ')
    // 删光以后浏览器会留一个换行，当成空的
    if (text === '\n') text = ''
    if (maxLength && text.length > maxLength) {
      text = text.slice(0, maxLength)
      el.innerText = text
    }
    onChange(text)
  }
  return (
    <div
      ref={ref}
      role="textbox"
      aria-multiline="true"
      aria-placeholder={placeholder}
      data-placeholder={placeholder}
      className="plain-textarea"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      onInput={read}
      onBlur={read}
      style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflowY: 'auto', cursor: 'text', ...style }}
    />
  )
}
