// 改一个角色：名字、类型、能力、图标、夜里唤不唤醒和提示、提醒标记
import { t } from '../i18n'
import { Page } from '../ui/Page'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import { teamInk } from '../game/teams'
import { SetGroup, SetRow, SetSwitch } from '../settings/SettingsKit'
import { updateDraft } from './store'
import { useState } from 'react'
import { endOfNight, jinxSides, MAKER_TEAMS, renameInJinxes, type Draft, type DraftRole } from './draft'
import { Field, joinList, pickImage, RoleIcon, SmallButton, splitList } from './parts'
import { teamTitle } from './roleNames'
import { AIDrawButton, AIFillButton } from './AIParts'
import { fillable, iconPrompt } from './ai'

export function RoleEditor({ draft, roleKey, zIndex, onClose }: { draft: Draft; roleKey: string; zIndex: number; onClose: () => void }) {
  const role = draft.roles.find((r) => r.key === roleKey)
  // 相克里写的是名字：打开时记下哪几处写的是他，改名时只改这几处。边打字边按名字找的话，删空了就找不回来，打到一半和别人重名还会改错
  const [sides] = useState(() => jinxSides(draft.jinxes, role ? role.name.trim() || role.lastName || '' : ''))
  if (!role) return null
  const set = (fields: Partial<DraftRole>) => updateDraft(draft.id, (d) => {
    const old = d.roles.find((r) => r.key === roleKey)
    // 改了名字：相克里写的名字跟着改；删空了先留着原来的名字
    const jinxes = fields.name !== undefined ? renameInJinxes(d.jinxes, sides, fields.name) : d.jinxes
    const lastName = fields.name === undefined ? {} : { lastName: fields.name.trim() ? undefined : old?.name.trim() || old?.lastName }
    return { ...d, jinxes, roles: d.roles.map((r) => (r.key === roleKey ? { ...r, ...fields, ...lastName } : r)) }
  })
  const remove = () => showAlert({
    title: t('移除“{name}”？', { name: role.name.trim() || t('这个角色') }),
    buttons: [{ label: t('取消'), role: 'cancel' }, {
      label: t('移除'), role: 'destructive',
      action: () => { onClose(); updateDraft(draft.id, (d) => ({ ...d, roles: d.roles.filter((r) => r.key !== roleKey), jinxes: d.jinxes.filter((_, i) => !sides.some((s) => s.index === i)) })) },
    }],
  })
  const ids = draft.roles.filter((r) => r.key !== roleKey).map((r) => r.id)
  const pick = async () => { const url = await pickImage(true); if (url) set({ image: url }) }

  return (
    <Page title={role.name.trim() || t('原创角色')} onClose={onClose} zIndex={zIndex} width={640} bodyStyle={{ padding: '6px 16px 28px', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '4px 4px 0' }}>
        <RoleIcon image={role.image} name={role.name} team={role.team} size={72} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <SmallButton onClick={() => { void pick() }}><SFIcon name="photo" size={15} />{role.image ? t('换图标') : t('上传图标')}</SmallButton>
          <AIDrawButton draftId={draft.id} target={role.key} prompt={iconPrompt(role)} logo={false} done={(image) => updateDraft(draft.id, (d) => ({ ...d, roles: d.roles.map((r) => (r.key === roleKey ? { ...r, image } : r)) }))} />
          {role.image ? <SmallButton onClick={() => set({ image: '' })}>{t('不用图标')}</SmallButton> : null}
        </div>
      </div>
      <Field label={t('名字')} value={role.name} onChange={(name) => set({ name })} max={30} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ ...rounded(13.5, 800), color: 'var(--muted)', padding: '0 4px' }}>{t('类型')}</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {MAKER_TEAMS.map((team) => {
            const on = role.team === team
            const ink = teamInk(team)
            return (
              <button key={team} onClick={() => set({ team })} style={{
                ...rounded(14, 800), padding: '7px 12px', borderRadius: 10,
                background: on ? `color-mix(in srgb, ${ink} 16%, var(--paper))` : 'var(--panel2)', color: on ? ink : 'var(--ink)',
                boxShadow: on ? `inset 0 0 0 1.5px ${ink}` : 'none',
              }}>{teamTitle(team)}</button>
            )
          })}
        </div>
      </div>
      <Field label={t('能力')} value={role.ability} onChange={(ability) => set({ ability })} lines={4} max={1000}
        hint={t('影响配版的写在方括号里，比如“[+1 外来者]”。只在首夜以外发动的写“每个夜晚*”。')} />
      {role.custom ? <AIFillButton draft={draft} keys={fillable(role) ? [role.key] : []} label={t('AI 照能力写夜晚提示和标记')} /> : null}

      <SetGroup title={t('夜晚')}>
        <SetRow title={t('首夜唤醒')} right={<SetSwitch on={role.firstAt !== null} onChange={(v) => set({ firstAt: v ? endOfNight(draft.roles, true) : null })} />}>
          {role.firstAt !== null ? <NightNote value={role.firstNightReminder} onChange={(firstNightReminder) => set({ firstNightReminder })} /> : null}
        </SetRow>
        <SetRow title={t('其他夜晚唤醒')} right={<SetSwitch on={role.otherAt !== null} onChange={(v) => set({ otherAt: v ? endOfNight(draft.roles, false) : null })} />}>
          {role.otherAt !== null ? <NightNote value={role.otherNightReminder} onChange={(otherNightReminder) => set({ otherNightReminder })} /> : null}
        </SetRow>
      </SetGroup>
      <div style={{ ...rounded(12.5, 600), color: 'var(--muted)', padding: '0 4px', marginTop: -10 }}>{t('可在“夜晚顺序”中拖动调整顺位。')}</div>

      <SetGroup title={t('提醒标记')} footer={t('用顿号隔开，比如“中毒、死亡”。全局标记是不放在座位上的那种。')}>
        <SetRow title={t('标记')}><ListField value={role.reminders} onChange={(reminders) => set({ reminders })} /></SetRow>
        <SetRow title={t('全局标记')}><ListField value={role.remindersGlobal} onChange={(remindersGlobal) => set({ remindersGlobal })} /></SetRow>
      </SetGroup>

      <SetGroup title={t('其他')}>
        <SetRow title={t('影响配版')} hint={t('能力里有方括号的打开，配版时会提醒说书人')} right={<SetSwitch on={role.setup} onChange={(setup) => set({ setup })} />} />
        <SetRow title={t('编号（id）')} hint={ids.includes(role.id.trim()) ? t('与已有角色 ID 重复，请更换') : t('剧本 JSON 里的编号，同一个剧本里不能重复')}>
          <Field label="" value={role.id} onChange={(id) => set({ id })} max={60} />
        </SetRow>
      </SetGroup>
      <div><SmallButton danger onClick={remove}><SFIcon name="trash" size={15} />{t('从剧本里移除')}</SmallButton></div>
    </Page>
  )
}

function NightNote({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Field label={t('给说书人的提示')} value={value} onChange={onChange} lines={2} max={800} inset placeholder={t('比如：唤醒占卜师，让他指向两名玩家……')} />
}

/** 一串标记：框里的字自己记着（不然打到一半的顿号会被整理掉），改了才拆开存 */
function ListField({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(() => joinList(value))
  // 外面改了（AI 补全）就换成新的；自己打字时拆开还是一样的，不动。
  // 导入的剧本里一个标记可能自己带着逗号、换行（“死亡，中毒”），两边都拆开再比，不然永远不一样、一直重画
  const joined = joinList(value)
  if (joinList(splitList(joined)) !== joinList(splitList(text))) setText(joined)
  return <Field label="" value={text} onChange={(v) => { setText(v); onChange(splitList(v)) }} max={400} />
}
