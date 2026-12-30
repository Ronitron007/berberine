import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parentPort, Worker } from 'node:worker_threads'
import { cacheFolder } from './lib/cache.ts'
import { readMeaning } from './lib/meaning.ts'
import { parseGuidelines } from './lib/record.ts'
import { guidelineSearch, readVectors, type Filters, type GuidelineSearch } from './lib/search.ts'
import { DATA } from './place.ts'
import { cardOf, fullRule, type Adopted, type FullRule, type RuleCard } from './rules.ts'

interface FindQuestion { kind: 'find', query: string, filters: Filters, limit: number }
interface RuleQuestion { kind: 'rule', id: string }
interface AddressQuestion { kind: 'address', url: string }
type Question = FindQuestion | RuleQuestion | AddressQuestion
type Address = 'page' | 'image' | 'video' | null
interface Topic { name: string, count: number | null }
interface Found { rules: RuleCard[], total: number, topics: Topic[], byMeaning: boolean }
type Answer = Found | FullRule | Address
type AnswerTo<Q extends Question> = Q extends FindQuestion ? Found : Q extends RuleQuestion ? FullRule | null : Address
interface Sent { at: number, question: Question }
type Reply = { at: number, answer: Answer } | { at: number, refusal: string }

const FOUND_FOR_A_QUESTION = 60

function openSearch(): GuidelineSearch {
  const guidelines = parseGuidelines(readFileSync(join(DATA, 'guidelines.jsonl'), 'utf8'))
  const [model, vectors] = [join(cacheFolder(), 'minilm.bin'), join(DATA, 'vectors.bin')]
  if (!existsSync(model) || !existsSync(vectors)) return guidelineSearch(guidelines)
  return guidelineSearch(guidelines, { meaning: readMeaning(readFileSync(model)), vectors: readVectors(readFileSync(vectors)) })
}

function readAdopted(): Map<string, Adopted> {
  const lines = readFileSync(join(DATA, 'adopted.jsonl'), 'utf8').split('\n').filter((line) => line !== '')
  return new Map(lines.map((line) => JSON.parse(line) as Adopted).map((adopted) => [adopted.id, adopted]))
}

export function answerQuestions(): void {
  const search = openSearch()
  const adopted = readAdopted()
  const every = search.find('', {}, search.count).map(({ guideline }) => guideline)
  const pages = new Set(every.flatMap(({ sources }) => sources.map(({ url }) => url)))
  const pictures = new Map(every.flatMap(({ figures }) => figures).flatMap(({ url, dark, type }) => (dark === undefined ? [url] : [url, dark]).map((one) => [one, type === 'video' ? 'video' : 'image'] as const)))
  const names = [...new Set(every.map(({ category }) => category))]
  const topicsOf = (query: string, filters: Filters): Topic[] => {
    const filled = names.map((topic) => ({ name: topic, count: search.find('', { ...filters, category: topic }, search.count).length })).filter(({ count }) => count > 0)
    return query.trim() === '' ? filled : filled.map(({ name }) => ({ name, count: null }))
  }
  const address = ({ url }: AddressQuestion): Address => pages.has(url) ? 'page' : pictures.get(url) ?? null
  const find = ({ query, filters, limit }: FindQuestion): Found => {
    const all = search.find(query, filters, query.trim() === '' ? search.count : FOUND_FOR_A_QUESTION)
    return { rules: all.slice(0, limit).map(({ guideline }) => cardOf(guideline, adopted.get(guideline.id))), total: all.length, topics: topicsOf(query, filters), byMeaning: search.byMeaning }
  }
  const rule = ({ id }: RuleQuestion): FullRule | null => {
    const guideline = search.get(id)
    return guideline === undefined ? null : fullRule(guideline, adopted.get(guideline.id))
  }
  const answerTo = (question: Question): Answer => question.kind === 'find' ? find(question) : question.kind === 'rule' ? rule(question) : address(question)
  parentPort?.on('message', ({ at, question }: Sent) => {
    try {
      parentPort?.postMessage({ at, answer: answerTo(question) } satisfies Reply)
    } catch (error) {
      parentPort?.postMessage({ at, refusal: error instanceof Error ? error.message : String(error) } satisfies Reply)
    }
  })
}

interface Waiting { done: (answer: Answer) => void, fail: (error: Error) => void }
export interface Engine { ask: <Q extends Question>(question: Q) => Promise<AnswerTo<Q>>, stop: () => void }

function startWorker(waiting: Map<number, Waiting>, ended: (worker: Worker, reason: string) => void): Worker {
  const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { guidelines: true } })
  worker.unref()
  worker.on('message', (reply: Reply) => {
    const asked = waiting.get(reply.at)
    waiting.delete(reply.at)
    if ('refusal' in reply) asked?.fail(new Error(reply.refusal))
    else asked?.done(reply.answer)
  })
  worker.on('error', (error) => { ended(worker, `the search stopped: ${error.message}`) })
  worker.on('exit', () => { ended(worker, 'the search stopped') })
  return worker
}

export function openEngine(): Engine {
  const waiting = new Map<number, Waiting>()
  let running: Worker | undefined
  let count = 0
  const ended = (worker: Worker, reason: string): void => {
    if (running !== worker) return
    running = undefined
    for (const { fail } of waiting.values()) fail(new Error(reason))
    waiting.clear()
  }
  return {
    ask: <Q extends Question>(question: Q) => new Promise<AnswerTo<Q>>((done, fail) => {
      running ??= startWorker(waiting, ended)
      count += 1
      waiting.set(count, { done: (answer) => { done(answer as AnswerTo<Q>) }, fail })
      running.postMessage({ at: count, question } satisfies Sent)
    }),
    stop: () => {
      const worker = running
      if (worker === undefined) return
      ended(worker, 'the widget stopped')
      void worker.terminate()
    },
  }
}
