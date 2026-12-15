import { describe, expect, it } from 'vitest'
import { assistantPrompt, checkTags, checkTitle, cleanIdeas, cleanOptimize, parseJson, type AssistantContext } from '../shared/assistant'
import type { Keyword } from '../shared/keywords'

const kw = (text: string, outliers: number, avgScore: number): Keyword => ({
  text, key: text, outliers, videos: outliers + 1, avgScore, hitRate: 0.8, variants: [], videoIds: [],
})
const words = [kw('stream deck casero', 4, 9), kw('obs', 3, 2.1), kw('plugin', 2, 2.5)]

describe('revisar títulos con datos', () => {
  it('encaje alto con una frase fuerte, medio con una débil, bajo sin frases', () => {
    expect(checkTitle('Mi Stream Deck casero por 15 dólares', words).fit).toBe('alto')
    expect(checkTitle('Un plugin que te ahorra tiempo', words).fit).toBe('medio')
    expect(checkTitle('Mi escritorio nuevo', words).fit).toBe('bajo')
    expect(checkTitle('Mi Stream Deck casero', words).matches.map((k) => k.text)).toEqual(['stream deck casero'])
  })
  it('marca los títulos largos y los parecidos a los tuyos', () => {
    expect(checkTitle('a'.repeat(61), words).long).toBe(true)
    expect(checkTitle('Probé un Stream Deck casero 30 días', words, ['Probé un stream deck casero durante 30 días']).similarTo).not.toBeNull()
    expect(checkTitle('Cómo configurar OBS', words, ['Mi escritorio 2026']).similarTo).toBeNull()
  })
  it('las etiquetas caben y se marcan las de los outliers', () => {
    const r = checkTags(['stream deck casero', 'OBS', 'obs', 'diy'], [kw('stream deck casero', 4, 9)])
    expect(r.tags.map((t) => t.text)).toEqual(['stream deck casero', 'OBS', 'diy'])
    expect(r.tags[0]!.word?.outliers).toBe(4)
    expect(r.chars).toBeLessThanOrEqual(r.limit)
  })
})

describe('leer lo que devuelve la IA', () => {
  it('acepta JSON envuelto y descarta lo que no sirve', () => {
    expect(parseJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(parseJson('nada')).toBeNull()
    expect(cleanOptimize({ titles: [] })).toBeNull()
    const ok = cleanOptimize({ titles: [{ text: 'Uno', why: 'x' }, 'Dos'], tags: ['a', 3], thumbnailTexts: ['HAZLO'] })!
    expect(ok.titles.map((t) => t.text)).toEqual(['Uno', 'Dos'])
    expect(ok.tags).toEqual(['a'])
  })
  it('las ideas solo citan videos que estaban en los datos', () => {
    const r = cleanIdeas({ ideas: [{ title: 'Idea', angle: 'y', basedOn: ['[v1]', 'inventado'] }] }, new Set(['v1']))!
    expect(r.ideas[0]!.basedOn).toEqual(['v1'])
  })
})

describe('pedido', () => {
  const ctx: AssistantContext = {
    channelTitle: 'alejoxcode', subscribers: 620, recent: [], best: [],
    niche: [{ id: 'v1', title: 'Stream deck casero', channel: 'Otro', score: 9, views: 50000, ageDays: 10 }],
    titleWords: words, tagWords: [], searchTerms: ['plugin obs'],
  }
  it('incluye datos, ids y la forma del JSON', () => {
    const p = assistantPrompt('optimize', ctx, { title: 'Mi plugin', about: 'un plugin de OBS' })
    expect(p.user).toContain('[v1]')
    expect(p.user).toContain('stream deck casero')
    expect(p.user).toContain('"titles"')
    expect(p.system).toContain('No inventes cifras')
    expect(assistantPrompt('ideas', ctx).user).toContain('"basedOn"')
  })
})

describe('frases repetidas en el encaje', () => {
  it('no muestra una palabra suelta si ya está la frase que la contiene', () => {
    const list = [kw('stream', 4, 13), kw('stream deck casero', 3, 15)]
    expect(checkTitle('Stream Deck casero por 15 dólares', list).matches.map((k) => k.text)).toEqual(['stream deck casero'])
  })
})
