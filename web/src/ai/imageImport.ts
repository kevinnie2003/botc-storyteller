// 图片生成剧本的过程和结果。放在模块里跑（jobs.ts）：关掉面板照样生成，再打开接着看；结果存一份在本机，网页被系统关掉也还在。
// 1. AI 读图，先写角色名单：名单一出来就在剧本库里对一下（有现成的就提示），顺便把这些角色的资料取来
// 2. 照图抄完后从库里补图标、提示、标记（规则在 imageScript.ts）
// 3. 库里没有的角色，再让 AI 写一次提示和标记（不带图，很短）。这一步没成也能用，可以再补
import { create } from 'zustand'
import { useNav } from '../nav'
import { fetchLibrary, fetchLibraryScript } from '../net/library'
import type { LibraryEntry } from '../game/scriptLibrary'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'
import { AIError, aiExtractJSON, aiSendStreaming, chatMessage } from './client'
import { isObject, str, strings } from './common'
import { addKnown, buildScript, closest, fillWritten, matchLibrary, parseRead, partialNames, scriptsFor, type KnownRoles, type LibraryMatch } from './imageScript'
import { aiJobBusy, cancelAIJob, clearAIJob, runAIJob, setAIJobError, type AIJobIO } from './jobs'
import { scriptFillSystem, scriptFillUser, scriptImportSystem, scriptImportUser, scriptRefineSystem, scriptRefineUser } from './prompts'
import { aiPrepareImage, applyPatch, compactJSON, fillIcons, isCharacter, type ScriptItem } from './scriptTools'

export const IMPORT_JOB = 'imageScript'
/** 通知条上点“查看”时发的事件，开始页打开面板 */
export const OPEN_IMPORT = 'open-image-script'
const SAVED = 'ImageScript'

interface Result {
  script: ScriptItem[]
  notes: string[]
  /** 和库里写法差几个字的：条目 id → 库里写的 */
  differ: Record<string, string>
  /** 要对着图看一眼的条目 id */
  check: string[]
  /** 夜晚提示还没补上的条目 id */
  unfilled: string[]
  lastChange: string
}
interface ImageImport extends Result {
  imageURL: string
  image: File | null
  jpeg: string | null
  match: LibraryMatch | null
}
const EMPTY: Result = { script: [], notes: [], differ: {}, check: [], unfilled: [], lastChange: '' }

function saved(): Result {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SAVED) ?? 'null')
    if (isObject(v) && Array.isArray(v.script) && v.script.length) {
      return { script: v.script.filter(isObject), notes: strings(v.notes), differ: isObject(v.differ) ? v.differ as Record<string, string> : {}, check: strings(v.check), unfilled: strings(v.unfilled), lastChange: '' }
    }
  } catch { /* 坏了当没有 */ }
  return EMPTY
}

export const useImageImport = create<ImageImport>(() => ({ ...saved(), imageURL: '', image: null, jpeg: null, match: null }))
const set = useImageImport.setState
useImageImport.subscribe((s, prev) => {
  if (s.script === prev.script && s.notes === prev.notes && s.differ === prev.differ && s.check === prev.check && s.unfilled === prev.unfilled) return
  try {
    if (s.script.length) localStorage.setItem(SAVED, JSON.stringify({ script: s.script, notes: s.notes, differ: s.differ, check: s.check, unfilled: s.unfilled }))
    else localStorage.removeItem(SAVED)
  } catch { /* 存不下就只在关网页之前有 */ }
})

/** 停掉正在跑的、清空（用这个剧本开局了、换了图、改用库里的） */
export function resetImport() {
  cancelAIJob(IMPORT_JOB)
  clearAIJob(IMPORT_JOB)
  const { imageURL } = useImageImport.getState()
  if (imageURL) URL.revokeObjectURL(imageURL)
  set({ ...EMPTY, imageURL: '', image: null, jpeg: null, match: null })
}

export function pickImage(image: File) {
  resetImport()
  set({ image, imageURL: URL.createObjectURL(image) })
}

/** 改一个条目（说书人在结果里直接改） */
export const editItem = (id: unknown, fields: ScriptItem) => set((s) => ({ script: s.script.map((it) => (it.id === id ? { ...it, ...fields } : it)) }))
export const removeItem = (id: unknown) => set((s) => ({ script: s.script.filter((it) => it.id !== id), unfilled: s.unfilled.filter((x) => x !== id) }))
/** 这个角色看过了：不再标出来 */
export const looked = (id: string) => set((s) => ({ check: s.check.filter((x) => x !== id), differ: Object.fromEntries(Object.entries(s.differ).filter(([k]) => k !== id)) }))

const open = () => {
  if (useNav.getState().viewNumber === 0) window.dispatchEvent(new Event(OPEN_IMPORT))
  else showAlert({ title: t('图片生成剧本'), message: t('离开城镇，在开始页点“开始游戏”“用图片生成剧本”就能看到。'), buttons: [{ label: t('好') }] })
}

function run(work: (io: AIJobIO, signal: AbortSignal) => Promise<void>) {
  if (aiJobBusy(IMPORT_JOB)) return
  void runAIJob(IMPORT_JOB, IMPORT_JOB, { title: t('图片生成剧本'), open }, (io) => work(io, io.signal))
}

const inTime = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), ms))])

/** 从剧本库里了解这些角色。连不上就当库里没有，全让 AI 写 */
function librarian() {
  const library: Promise<LibraryEntry[]> = inTime(fetchLibrary(), 10_000).catch(() => [])
  const known: KnownRoles = new Map(), done = new Set<string>()
  const read = async (names: string[], max: number) => {
    const entries = scriptsFor(names, (await library).filter((e) => !done.has(e.id)), max)
    for (const e of entries) done.add(e.id)
    await Promise.all(entries.map(async (e) => { try { addKnown(known, await inTime(fetchLibraryScript(e.id), 10_000)) } catch { /* 少一份没关系 */ } }))
  }
  return { library, known, learn: (names: string[]) => read(names.filter((n) => !known.has(n)), 8), more: (names: string[]) => read(names, 6) }
}

export async function generateScript() {
  const { image } = useImageImport.getState()
  if (aiJobBusy(IMPORT_JOB)) return
  const jpeg = image ? await aiPrepareImage(image) : null
  if (!jpeg) { setAIJobError(IMPORT_JOB, IMPORT_JOB, t('请先选择一张剧本图片。')); return }
  const { script, notes, differ, check: checking, unfilled } = useImageImport.getState()
  set({ ...EMPTY, jpeg, match: null })
  // 重新生成停掉了、没成：上一次的剧本放回来（还是这张图的话）
  const putBack = () => {
    const now = useImageImport.getState()
    if (script.length && !now.script.length && now.image === image) set({ script, notes, differ, check: checking, unfilled })
  }
  run(async (io, signal) => {
    signal.addEventListener('abort', putBack)
    try { await readPicture(jpeg, io, signal) } catch (e) { if (!signal.aborted) putBack(); throw e }
  })
}

async function readPicture(jpeg: string, io: AIJobIO, signal: AbortSignal) {
  io.progress(t('正在读图…'))
  const lib = librarian()
  let early: Promise<void> | null = null, total = 0
  const gotNames = async (names: string[]) => {
    total = names.length
    const match = matchLibrary(names, await lib.library)
    if (!signal.aborted) set({ match })
    await lib.learn(names)
  }
  const answer = await aiSendStreaming({
    system: scriptImportSystem, messages: [chatMessage('user', scriptImportUser)], imageJPEG: jpeg, maxTokens: 32000, effort: 'low', signal,
    onProgress: (partial) => {
      if (!early) { const names = partialNames(partial); if (names) early = gotNames(names) }
      const n = partial.split('"ability"').length - 1
      if (n) io.progress(total >= n ? t('已抄好 {n} / {total} 个角色…', { n, total }) : t('已写出 {n} 个角色…', { n }))
    },
  })
  const read = parseRead(aiExtractJSON(answer))
  if (!read) throw new AIError('badFormat', t('没有读出角色。请换一张更清晰的图片，或者换一个模型。'))
  io.progress(t('正在从剧本库补图标和提示…'))
  await early
  const names = read.roles.map((r) => r.name)
  await gotNames(names)
  // 能力和取到的写法不完全一样的：再多看几份别的剧本，也许有一模一样的
  const unsure = read.roles.filter((r) => { const c = closest(lib.known, r.name, r.ability); return c && c.score < 1 }).map((r) => r.name)
  if (unsure.length) await lib.more(unsure)
  // 英文剧本：剧本库里多半没有英文名，用自带的英文官方角色
  if (names.some((n) => !lib.known.has(n) && /^[\x20-\x7e]+$/.test(n))) {
    const { officialRoles } = await import('../game/officialRoles')
    addKnown(lib.known, officialRoles.filter((r) => names.includes(r.name)))
  }
  if (signal.aborted) return
  const { items, differ, check, unknown } = buildScript(read, lib.known)
  fillIcons(items)
  set({ script: items, notes: read.notes, differ, check, unfilled: unknown })
  // 已经抄好了，补提示没成不算失败
  if (unknown.length) await fill(io, signal).catch((e) => { if (signal.aborted) throw e })
}

async function fill(io: AIJobIO, signal: AbortSignal) {
  const { script, unfilled } = useImageImport.getState()
  const roles = script.filter((it) => unfilled.includes(str(it.id)))
  io.progress(t('正在写 {n} 个新角色的夜晚提示…', { n: roles.length }))
  const answer = await aiSendStreaming({
    system: scriptFillSystem, maxTokens: 12000, effort: 'low', signal, onProgress: () => {},
    messages: [chatMessage('user', scriptFillUser(roles.map((r) => ({ name: str(r.name), team: str(r.team), ability: str(r.ability), first: !!r.firstNight, other: !!r.otherNight }))))],
  })
  const reply = aiExtractJSON(answer)
  // 等的时候说书人可能改了名字、能力：按发出去时的名字对，只填提示和标记
  const sent = roles.map((r) => ({ ...r }))
  const left = fillWritten(sent, unfilled, reply)
  fillIcons(sent)
  const got = new Map(sent.filter((r) => !left.includes(str(r.id))).map((r) => [r.id, r]))
  set((s) => ({
    unfilled: left.filter((id) => s.script.some((it) => it.id === id)),
    script: s.script.map((it) => {
      const w = got.get(it.id)
      if (!w) return it
      return {
        ...it, setup: w.setup, reminders: w.reminders, remindersGlobal: w.remindersGlobal, image: it.image || w.image,
        firstNightReminder: str(it.firstNightReminder) || w.firstNightReminder, otherNightReminder: str(it.otherNightReminder) || w.otherNightReminder,
      }
    }),
  }))
}
/** 上次没补上的再补一次 */
export const fillAgain = () => run(fill)

export function refineScript(instruction: string, done: () => void) {
  run(async (io, signal) => {
    io.progress(t('正在修改…'))
    const { script, notes, jpeg } = useImageImport.getState()
    const answer = await aiSendStreaming({
      system: scriptRefineSystem, messages: [chatMessage('user', scriptRefineUser(compactJSON(script), notes, instruction))],
      imageJPEG: jpeg, maxTokens: 16000, effort: 'low', signal, onProgress: () => {},
    })
    const patch = aiExtractJSON(answer)
    if (!isObject(patch)) throw new AIError('badFormat', t('不是 JSON'))
    const items = useImageImport.getState().script.map((it) => ({ ...it }))
    const changed = applyPatch(patch, items)
    fillIcons(items)
    set({ script: items, notes: strings(patch.notes).slice(0, 5), lastChange: str(patch.summary) || t('改了 {n} 处', { n: changed }) })
    done()
  })
}

export const noIcon = (script: ScriptItem[]) => script.filter((it) => isCharacter(it) && !it.image).map((it) => str(it.name))
