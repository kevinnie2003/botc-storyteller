// 输入框，但不是 <input> / <textarea>：iPhone 的 Safari 会给表单输入框加“自动填充联系人”，
// 而且不听 autocomplete="off"。可编辑的 div 不算表单输入框，就不会出现。
// 默认是多行的；singleLine 是单行，回车不换行，交给 onEnter。
// 中文输入法拼字时不改写框里的内容（去换行、截长度、外面改值写回都等选完字再做），不然 iPhone 的候选词会消失。
// 要输中文的框都用这个，别用 <input>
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
  /** 中文输入法正在拼字（这时候绝不能改写框里的内容） */
  const composing = useRef(false)
  /**
   * 框里现在的字：不换行空格当普通空格（iPhone 打连续空格会插不换行空格）；
   * 删光或打字时浏览器会在最后留一个换行，不算内容。单行的尤其不能因为这个换行去改写内容
   */
  const textOf = (el: HTMLElement) => {
    let text = el.innerText.replace(/\u00a0/g, ' ')
    if (text === '\n') text = ''
    if (singleLine) text = text.replace(/[\r\n]+$/, '')
    return text
  }
  // 外面改了内容（比如清空、发送后、点了预设词）才写回去；自己打字时不动，免得光标跳走。
  // 比的时候用 textOf，不然每次都会把整段字重写一遍，字多了很卡；拼字时不写
  useEffect(() => {
    const el = ref.current
    if (!el || composing.current) return
    if (textOf(el) !== value) {
      const focused = document.activeElement === el
      el.innerText = value
      if (focused) caretToEnd(el)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    let text = textOf(el)
    // 拼字时只把字报给外面，不整理、不改写（改了 iPhone 会把拼音直接上屏，候选词没了），选完字再整理
    if (composing.current) { onChange(text); return }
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
      onCompositionStart={() => { composing.current = true }}
      onCompositionEnd={() => { composing.current = false; read() }}
      onKeyDown={onKeyDown}
      style={singleLine
        // overflow: hidden 的单行框在竖排里会被压扁（min-height 变成 0），所以默认不缩
        ? { whiteSpace: 'pre', overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none', cursor: 'text', flexShrink: 0, ...style }
        : { whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflowY: 'auto', cursor: 'text', ...style }}
    />
  )
})
