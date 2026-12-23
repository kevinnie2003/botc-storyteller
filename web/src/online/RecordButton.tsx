// 提名投票面板上的录音（online/recorder.ts）：没在录是分段控件左边一个麦克风按钮，点了选录公聊还是私聊；
// 录着时下面一条，只占一行：录了多久、转了几段（点了看说明，里面能直接打开“记录”的“录音”），切换公聊、私聊，停止；停了结果还留着
import { setGame, useGame } from '../game/store'
import { talkWho } from '../game/talkWho'
import { useHost } from '../net/host'
import { SetSegments } from '../settings/SettingsKit'
import { canRecord, setRecordWith, startRecording, stopRecording, switchRecording, usesGPT, useRecorder, useTalkCount } from './recorder'
import { TalkHelp, TalkRunning, TalkStatus, TalkStopped } from './TalkStatus'
import { showAlert } from '../ui/Alert'
import { SeatGrid } from '../ui/SeatGrid'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

/** 选和几号私聊。只写昵称不写角色：来私聊的人就在旁边看着 */
function WhoWith() {
  const picked = useRecorder((s) => s.with)
  const count = useGame((s) => s.playersAssignedCharacters.length)
  const seats = useHost((s) => s.room?.seats)
  const tiles = Array.from({ length: count }, (_, i) => ({ id: i, label: talkWho(i), sub: seats?.[i]?.name }))
  return <SeatGrid tiles={tiles} picked={picked} onChange={setRecordWith} min={68} />
}

const Note = ({ children }: { children: React.ReactNode }) => (
  <div style={{ ...rounded(14), lineHeight: 1.45, color: 'color-mix(in srgb, currentColor 70%, transparent)', whiteSpace: 'pre-wrap' }}>{children}</div>
)

/** 开始录之前：选公聊还是私聊，私聊选和几号。说明只留一句（2026-12-22 用户嫌一大段像免责声明）：收费在 AI 设置里写着，谁能看玩家手机上写着 */
function StartForm() {
  const secret = useRecorder((s) => s.secret)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}>
      <SetSegments full options={[[0, t('公聊和提名')], [1, t('私聊')]]} value={secret ? 1 : 0} onChange={(v) => useRecorder.setState({ secret: v === 1 })} />
      {secret ? <><div style={rounded(16, 700)}>{t('谁来找你？可以多选，不选也能录')}</div><WhoWith /></> : null}
      <Note>{t('先跟在场的人说一声，录的时候别锁屏。')}</Note>
    </div>
  )
}

function askStart() {
  useRecorder.setState({ secret: false })
  setRecordWith([])
  showAlert({
    title: t('录音转文字'),
    content: <StartForm />,
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('开始录音'), action: () => { void startRecording(useRecorder.getState().secret) } }],
  })
}

/** 录着公聊时有人来找：选好和几号就切过去 */
function askSecret() {
  setRecordWith([])
  showAlert({
    title: t('录私聊'),
    content: <div style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}><div style={rounded(16, 700)}>{t('谁来找你？可以多选，不选也能录')}</div><WhoWith /><Note>{t('先告诉他正在录音。说完点“公聊”切回来。')}</Note></div>,
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('开始'), action: () => switchRecording(true) }],
  })
}

/** 分段控件左边的麦克风：没在录时点了开始 */
export function RecordButton() {
  const on = useRecorder((s) => s.on)
  if (on || !canRecord()) return null
  return (
    <button
      aria-label={t('录音转文字')}
      onClick={askStart}
      style={{ width: 40, height: 40, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--panel2)', color: 'var(--ink)' }}
    ><SFIcon name="mic" size={18} /></button>
  )
}

/** 点“说明”看到的：开着时数也跟着变 */
function Help() {
  const { count, stuck } = useTalkCount()
  const left = useRecorder((s) => s.left)
  return (
    <TalkHelp
      count={count}
      stuck={stuck}
      where={t('点“看文字”，或者打开“记录”的“录音”')}
      note={usesGPT() ? t('现在用的是 GPT，GPT 转不了的会换成免费的。') : left !== null ? t('现在用的是免费的，今天还剩 {n} 分钟。想更准可以在 AI 设置里换成 GPT。', { n: left }) : t('现在用的是免费的，每天限量。想更准可以在 AI 设置里换成 GPT。')}
    />
  )
}

/** 要马上知道的：GPT 转不了改用免费的、免费额度快用完了 */
function useUrgent(): string {
  const { fellBack, left } = useRecorder()
  return [
    usesGPT() && fellBack ? t('GPT 转不了，换成免费的了') : '',
    !usesGPT() && left !== null && left < 30 ? t('免费的今天只剩 {n} 分钟了', { n: left }) : '',
  ].filter(Boolean).join(t('，'))
}

/** 直接打开“记录”的“录音”那一页 */
function readTalk() {
  useRecorder.setState({ read: true })
  setGame({ showConversation: true })
}

/** 这一局录了几段、几段转成了文字、几段没转成（“记录”的“录音”最上面） */
export function RecordStatus() {
  const { count, stuck } = useTalkCount()
  return <TalkStatus count={count} stuck={stuck} urgent={useUrgent()} help={<Help />} />
}

/** “私聊”那一格：正在录时写和几号，点了能改。人多只写几个人，免得把录音条撑宽 */
function SecretLabel({ on, seats }: { on: boolean; seats: number[] }) {
  if (!on) return <>{t('私聊')}</>
  return <>{t('私聊')}{seats.length ? ` ${seats.length > 2 ? t('{n} 人', { n: seats.length }) : seats.map((s) => s + 1).join(t('、'))}` : ''}<SFIcon name="pencil" size={11} /></>
}

/** 录着时只占一行：录了多久、转了几段，切换公聊和私聊（录着私聊时再点“私聊”改和几号），停止。停了以后只留结果 */
export function RecordingBar() {
  const { on, closed, since, secret, with: withSeats } = useRecorder()
  const { count, stuck } = useTalkCount()
  const urgent = useUrgent()
  if (!on && (!count.total || closed)) return null
  return (
    <div style={{ margin: '0 6px 4px' }}>
      {on ? (
        <TalkRunning since={since} count={count} stuck={stuck} urgent={urgent} help={<Help />} onRead={readTalk} onStop={stopRecording}>
          <SetSegments
            options={[[0, t('公聊')], [1, <SecretLabel key="s" on={secret} seats={withSeats} />]]}
            value={secret ? 1 : 0}
            onChange={(v) => {
              if (v === 0) { if (secret) switchRecording(false) }
              else if (secret) showAlert({ title: t('和谁私聊'), content: <WhoWith /> })
              else askSecret()
            }}
          />
        </TalkRunning>
      ) : <TalkStopped count={count} stuck={stuck} help={<Help />} onRead={readTalk} onClose={() => useRecorder.setState({ closed: true })} />}
    </div>
  )
}
