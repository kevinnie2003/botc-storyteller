// 拿一大批真实剧本比对读剧本的结果：平时跳过。改写读剧本前先存一份基准，改完再比
//   CORPUS=剧本目录 CORPUS_OUT=基准.json npx vitest run scripts/loadScript.corpus.test.ts
// 目录里每个 .json 是一份剧本（比如剧本库全部剧本），结果写进 CORPUS_OUT，两份用 diff 比
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { demonInfo, minionInfo } from '../src/game/builtins'
import { loadGameData } from '../src/game/loadScript'
import { nightOrder } from '../src/game/nightOrder'
import { parseScriptJSON } from '../src/game/parseScript'

const dir = process.env.CORPUS
const out = process.env.CORPUS_OUT

it.skipIf(!dir || !out)('一批真实剧本的读法', () => {
  const result: Record<string, unknown> = {}
  for (const f of readdirSync(dir!).filter((x) => x.endsWith('.json')).sort()) {
    const parsed = parseScriptJSON(readFileSync(join(dir!, f), 'utf8'))
    if ('error' in parsed) { result[f] = { error: parsed.error }; continue }
    const s = loadGameData(parsed.items)
    const first = nightOrder([], s.playableCharacters, true)
    const other = nightOrder([], s.playableCharacters, false)
    result[f] = {
      ...s,
      minionInfo: { ...minionInfo }, demonInfo: { ...demonInfo },
      firstNight: first.night.map((x) => x.characterName), otherNight: other.night.map((x) => x.characterName),
    }
  }
  writeFileSync(out!, JSON.stringify(result, null, 1))
  expect(Object.keys(result).length).toBeGreaterThan(0)
})
