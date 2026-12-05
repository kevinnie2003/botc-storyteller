// 输入框，但不是 <input> / <textarea>：iPhone 的 Safari 会给表单输入框加“自动填充联系人”，
// 而且不听 autocomplete="off"。可编辑的 div 不算表单输入框，就不会出现。
// 默认是多行的；singleLine 是单行，回车不换行，交给 onEnter
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'

export interface PlainTextAreaProps {
  value: string
  onChange: (text: string) => void
  placeholder?: string
  style?: React.CSSProperties
  className?: string
  maxLength?: number
  autoFocus?: boolean
  singleLine?: boolean
  /** 单行时按回车（输入法选字时的回车不算） */
  onEnter?: () => void
  inputMode?: React.HTMLAttributes<HTMLDivElement>['inputMode']
  enterKeyHint?: React.HTMLAttributes<HTMLDivElement>['enterKeyHint']
}

/** 把光标放到最后 */
function caretToEnd(el: HTMLElement) {
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
  sel.removeAllRanges()
  sel.addRange(range)
}

export const PlainTextArea = forwardRef<HTMLDivElement, PlainTextAreaProps>(function PlainTextArea(
  { value, onChange, placeholder, style, className, maxLength, autoFocus, singleLine, onEnter, inputMode, enterKeyHint },
  outer,
) {
  const ref = useRef<HTMLDivElement>(null)
  useImperativeHandle(outer, () => ref.current!, [])
  // 外面改了内容（比如清空、发送后、点了预设词）才写回去；自己打字时不动，免得光标跳走。
  // 比的时候把不换行空格当普通空格（iPhone 打连续空格会插不换行空格，read 里换成了普通空格），
  // 不然每次都会把整段字重写一遍，字多了很卡
  useEffect(() => {
    const el = ref.current
    if (el && el.innerText.replace(/ /g, ' ') !== value) {
      const focused = document.activeElement === el
      el.innerText = value
      if (focused) caretToEnd(el)
    }
  }, [value])
  useEffect(() => {
    const el = ref.current
    if (!autoFocus || !el) return
    el.focus()
    caretToEnd(el)
  }, [autoFocus])
  const read = () => {
    const el = ref.current
    if (!el) return
    let text = el.innerText.replace(/ /g, ' ')
    // 删光以后浏览器会留一个换行，当成空的
    if (text === '\n') text = ''
    let rewrite = false
    // 单行的不要换行（比如粘贴进来的多行字）
    if (singleLine && /[\r\n]/.test(text)) { text = text.replace(/[\r\n]+/g, ' ').trim(); rewrite = true }
    if (maxLength && text.length > maxLength) { text = text.slice(0, maxLength); rewrite = true }
    if (rewrite) {
      el.innerText = text
      caretToEnd(el)
    }
    onChange(text)
  }
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!singleLine || e.key !== 'Enter') return
    e.preventDefault()
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    onEnter?.()
  }
  return (
    <div
      ref={ref}
      role="textbox"
      aria-multiline={singleLine ? undefined : 'true'}
      aria-placeholder={placeholder}
      data-placeholder={placeholder}
      className={className ? `plain-textarea ${className}` : 'plain-textarea'}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      inputMode={inputMode}
      enterKeyHint={enterKeyHint}
      onInput={read}
      onBlur={read}
      onKeyDown={onKeyDown}
      style={singleLine
        ? { whiteSpace: 'pre', overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none', cursor: 'text', ...style }
        : { whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflowY: 'auto', cursor: 'text', ...style }}
    />
  )
})
