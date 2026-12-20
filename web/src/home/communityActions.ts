// 社区里点名字加好友、管理员处理帖子和回复（删除、封禁、放出来、置顶）。帖子页和“待处理”共用
import { askFriend, moderate } from '../net/community'
import { alertInputValue, showAlert, type AlertButton } from '../ui/Alert'
import { showToast } from '../ui/Toasts'
import type { CommunityRole, ModAction } from '../game/community'
import { t } from '../i18n'

const fail = (title: string) => (e: Error) => showAlert({ title, message: e.message, buttons: [{ label: t('好') }] })
const cancel: AlertButton = { label: t('取消'), role: 'cancel' }

/**
 * 点了别人的名字：加为好友（发申请，对方同意才加上）。站长（owner）点普通人的名字还能设为管理员，
 * role 是这个人现在的身份；changed 设好以后（重新读取，名字旁边才有“管理员”）
 */
export function friendSheet(name: string, post: string, n: number | undefined, anchor?: HTMLElement | null, o: { owner?: boolean; role?: CommunityRole; changed?: () => void } = {}) {
  const ask = () => {
    askFriend(post, n).then(({ state }) => showToast({
      id: 'friend-ask', group: 'friend-ask',
      title: state === 'friends' ? t('你们已经是好友了') : state === 'added' ? t('你们成为好友了') : t('已发送好友申请'),
      ...(state === 'sent' ? { message: t('{name} 同意后就是好友了。', { name }) } : {}),
    })).catch(fail(t('没有发出去')))
  }
  const promote = () => showAlert({
    title: t('让 {name} 成为社区管理员？', { name }), message: t('管理员能审核、删除、置顶帖子和回复，封禁普通用户。以后可以在“社区管理”里撤销。'),
    buttons: [cancel, { label: t('设为管理员'), action: () => { moderate('promote', n === undefined ? post : `${post}#${n}`).then(() => { showToast({ id: 'mod', group: 'mod', title: t('{name} 成为了管理员', { name }) }); o.changed?.() }).catch(fail(t('没有处理成'))) } }],
  })
  showAlert({
    title: name, message: t('成为好友后能看到对方在哪个房间、看对方的战绩。'), sheet: true, anchor,
    buttons: [{ label: t('加为好友'), action: ask }, ...(o.owner && !o.role ? [{ label: t('设为管理员'), action: promote }] : []), cancel],
  })
}

/** 删除、封禁前问原因：会推送给被删的人，可以不写 */
function withReason(title: string, label: string, action: ModAction, target: string, done: () => void) {
  showAlert({
    title, message: t('写个原因，会推送给他，可以不写。'), input: { placeholder: t('原因'), value: '' },
    buttons: [cancel, { label, role: 'destructive', action: () => { moderate(action, target, alertInputValue().trim()).then(done).catch(fail(t('没有处理成'))) } }],
  })
}

/**
 * 管理员点“管理”：target 是帖子编号或“编号#第几条”。hidden 是举报的人多先藏起来了；pinned 只有帖子才有；
 * mine 是自己写的（不能封自己）；done 处理完以后（重新读取，删掉的帖子返回列表）
 */
export function modSheet(o: { target: string; post: boolean; hidden?: boolean; pinned?: boolean; mine?: boolean; role?: CommunityRole; owner?: boolean; anchor?: HTMLElement | null; done: (action: ModAction) => void }) {
  // 站长谁也封不了，管理员只有站长能封（封了也就不是管理员了）
  const canBan = !o.mine && (!o.role || (o.role === 'admin' && o.owner))
  const run = (action: ModAction) => () => { moderate(action, o.target).then(() => o.done(action)).catch(fail(t('没有处理成'))) }
  const buttons: AlertButton[] = [
    ...(o.hidden ? [{ label: t('审核通过'), action: run('ok') }] : []),
    ...(o.post ? [{ label: o.pinned ? t('取消置顶') : t('置顶'), action: run(o.pinned ? 'unpin' : 'pin') }] : []),
    { label: o.post ? t('删除这个帖子') : t('删除这条回复'), role: 'destructive', action: () => withReason(o.post ? t('删除这个帖子？') : t('删除这条回复？'), t('删除'), 'remove', o.target, () => o.done('remove')) },
    ...(!canBan ? [] : [{ label: t('删除并封禁写的人'), role: 'destructive' as const, action: () => withReason(o.post ? t('删除这个帖子，并且不让发帖的人再在社区发言？') : t('删除这条回复，并且不让写的人再在社区发言？'), t('封禁'), 'ban', o.target, () => o.done('ban')) }]),
    cancel,
  ]
  showAlert({ title: o.post ? t('管理这个帖子') : t('管理这条回复'), sheet: true, anchor: o.anchor, buttons })
}
