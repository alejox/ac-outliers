// Asistente con IA: la IA propone títulos, descripción, etiquetas e ideas, y la app los revisa con tus
// datos (frases que comparten los outliers, largo, parecido con tus títulos). Nada de esto inventa cifras.

import { normalizeText } from './filters'
import { tagChars, tagsToCopy, TAG_CHAR_LIMIT, type Keyword } from './keywords'

/** Títulos más largos se cortan en el celular y en las búsquedas. */
export const TITLE_VISIBLE = 60
export const TITLE_MAX = 100
/** Pedidos a la IA por persona cada 24 horas (borradores de comentarios incluidos). */
export const AI_LIMIT_PER_DAY = 40

export type AssistantMode = 'optimize' | 'ideas'

export interface ContextVideo {
  id: string
  title: string
  channel: string
  score: number | null
  views: number
  ageDays: number
}

export interface AssistantContext {
  channelTitle: string
  subscribers: number | null
  /** Tus últimos videos largos, con su score. */
  recent: ContextVideo[]
  /** Tus videos que mejor rindieron. */
  best: ContextVideo[]
  /** Outliers de los canales y temas que sigues. */
  niche: ContextVideo[]
  titleWords: Keyword[]
  tagWords: Keyword[]
  searchTerms: string[]
}

export interface OptimizeInput {
  /** Título actual (video tuyo) o idea en borrador. */
  title: string
  /** De qué trata, en palabras de quien escribe. */
  about: string
  description?: string
  tags?: string[]
}

export interface AiTitle {
  text: string
  why: string
}
export interface AiIdea {
  title: string
  angle: string
  basedOn: string[]
}
export interface OptimizeResult {
  titles: AiTitle[]
  description: string
  tags: string[]
  thumbnailTexts: string[]
  notes: string
}
export interface IdeasResult {
  ideas: AiIdea[]
}

const n = new Intl.NumberFormat('es', { maximumFractionDigits: 1 })
const line = (v: ContextVideo) =>
  `- [${v.id}] "${v.title}" · ${v.channel} · ${v.score === null ? 'sin score' : `${n.format(v.score)}× lo normal`} · ${n.format(v.views)} vistas · hace ${Math.round(v.ageDays)} días`
const words = (list: Keyword[]) => list.map((k) => `- "${k.text}": ${k.outliers} outliers, ${n.format(k.avgScore)}× promedio, en ${k.outliers} de ${k.videos} videos que la usan`)

/** El pedido a la IA. Pide JSON y que se apoye solo en los datos que van en el mensaje. */
export function assistantPrompt(mode: AssistantMode, ctx: AssistantContext, input?: OptimizeInput): { system: string; user: string } {
  const system = [
    'Eres estratega de contenido de YouTube. Ayudas a un creador a decidir títulos, descripciones, etiquetas e ideas.',
    'Te paso datos reales: sus videos, los outliers de su nicho (videos que rindieron varias veces lo normal de su canal) y las frases que esos outliers comparten.',
    'Reglas:',
    '- Apóyate en esos datos. Cuando una propuesta se base en un outlier o una frase, dilo en "why" con el dato (por ejemplo: "«stream deck casero» está en 4 outliers a 9×").',
    '- No inventes cifras, nombres de canales ni videos que no estén en los datos.',
    '- Escribe en el idioma del canal (por defecto, español neutro). Nada de clickbait engañoso: el título debe cumplir lo que promete el video.',
    `- Títulos de máximo ${TITLE_VISIBLE} caracteres si se puede (nunca más de ${TITLE_MAX}).`,
    '- Responde solo con JSON válido, sin texto antes ni después, con la forma que se pide.',
  ].join('\n')

  const parts: string[] = [
    `Canal: ${ctx.channelTitle}${ctx.subscribers ? ` (${n.format(ctx.subscribers)} suscriptores)` : ''}`,
  ]
  if (ctx.recent.length) parts.push(`Sus últimos videos:\n${ctx.recent.map(line).join('\n')}`)
  if (ctx.best.length) parts.push(`Sus videos que mejor rindieron:\n${ctx.best.map(line).join('\n')}`)
  if (ctx.niche.length) parts.push(`Outliers de su nicho (canales y temas que sigue):\n${ctx.niche.map(line).join('\n')}`)
  if (ctx.titleWords.length) parts.push(`Frases de título que comparten los outliers:\n${words(ctx.titleWords).join('\n')}`)
  if (ctx.tagWords.length) parts.push(`Etiquetas que comparten los outliers:\n${words(ctx.tagWords).join('\n')}`)
  if (ctx.searchTerms.length) parts.push(`Búsquedas con las que encuentran su canal: ${ctx.searchTerms.slice(0, 15).join(', ')}`)

  if (mode === 'optimize' && input) {
    parts.push(
      [
        'Video a mejorar:',
        `Título actual o idea: ${input.title || '(sin título todavía)'}`,
        `De qué trata: ${input.about || '(no lo dijo; dedúcelo del título)'}`,
        input.description ? `Descripción actual: ${input.description.slice(0, 1500)}` : '',
        input.tags?.length ? `Etiquetas actuales: ${input.tags.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    )
    parts.push(
      'Devuelve este JSON: {"titles":[{"text":"","why":""}] (5 opciones distintas), "description":"" (3 a 6 líneas: las 2 primeras enganchan y dicen de qué trata; luego qué aprenderá; sin enlaces inventados), "tags":[""] (10 a 15, de más específica a más general), "thumbnailTexts":[""] (3, de 2 a 4 palabras), "notes":"" (1 o 2 frases sobre qué cambió y por qué)}',
    )
  } else {
    parts.push(
      'Propón 6 ideas para su próximo video que encajen con su canal y con lo que está funcionando en su nicho. Evita repetir lo que ya hizo, salvo que proponga un ángulo nuevo.',
    )
    parts.push('Devuelve este JSON: {"ideas":[{"title":"","angle":"" (1 o 2 frases: el enfoque y por qué ahora),"basedOn":["id"] (los ids entre corchetes de los outliers en que se apoya, 1 a 3)}]}')
  }
  return { system, user: parts.join('\n\n') }
}

/** Lee el JSON que devuelve la IA aunque venga envuelto en ```json. null si no se puede leer. */
export function parseJson<T>(text: string): T | null {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  const start = t.search(/[[{]/)
  if (start < 0) return null
  try {
    return JSON.parse(t.slice(start)) as T
  } catch {
    const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'))
    try {
      return JSON.parse(t.slice(start, end + 1)) as T
    } catch {
      return null
    }
  }
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** Deja solo lo que tiene la forma esperada y recorta lo largo. */
export function cleanOptimize(raw: unknown): OptimizeResult | null {
  const r = raw as Record<string, unknown> | null
  if (!r || typeof r !== 'object') return null
  const titles = (Array.isArray(r.titles) ? r.titles : [])
    .map((t: any) => ({ text: str(t?.text ?? t, TITLE_MAX), why: str(t?.why, 300) }))
    .filter((t) => t.text)
    .slice(0, 6)
  if (titles.length === 0) return null
  return {
    titles,
    description: str(r.description, 3000),
    tags: (Array.isArray(r.tags) ? r.tags : []).map((t) => str(t, 60)).filter(Boolean).slice(0, 25),
    thumbnailTexts: (Array.isArray(r.thumbnailTexts) ? r.thumbnailTexts : []).map((t) => str(t, 40)).filter(Boolean).slice(0, 4),
    notes: str(r.notes, 400),
  }
}

export function cleanIdeas(raw: unknown, knownIds: Set<string>): IdeasResult | null {
  const r = raw as Record<string, unknown> | null
  const list = Array.isArray(r?.ideas) ? (r!.ideas as any[]) : []
  const ideas = list
    .map((i) => ({
      title: str(i?.title, TITLE_MAX),
      angle: str(i?.angle, 400),
      // Solo los videos que de verdad estaban en los datos.
      basedOn: (Array.isArray(i?.basedOn) ? i.basedOn : []).map((id: unknown) => String(id).replace(/[[\]]/g, '')).filter((id: string) => knownIds.has(id)).slice(0, 3),
    }))
    .filter((i) => i.title)
    .slice(0, 8)
  return ideas.length ? { ideas } : null
}

export type Fit = 'alto' | 'medio' | 'bajo'

export interface TitleCheck {
  length: number
  /** Se corta en el celular. */
  long: boolean
  /** Frases de outliers que usa. */
  matches: Keyword[]
  fit: Fit
  /** Se parece mucho a uno de tus títulos. */
  similarTo: string | null
}

const tokens = (s: string) => new Set(normalizeText(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2))

/**
 * Revisa un título con tus datos: qué frases de outliers usa (encaje), si se corta en el celular y si
 * se parece demasiado a uno que ya publicaste.
 */
export function checkTitle(title: string, titleWords: Keyword[], ownTitles: string[] = []): TitleCheck {
  const key = ` ${normalizeText(title).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
  const found = titleWords.filter((k) => key.includes(` ${k.key} `))
  // "stream" sobra si ya está "stream deck casero".
  const matches = found.filter((k) => !found.some((o) => o !== k && o.key.length > k.key.length && ` ${o.key} `.includes(` ${k.key} `)))
  const strong = matches.some((k) => k.outliers >= 3 && k.avgScore >= 3)
  const fit: Fit = strong || matches.length >= 2 ? 'alto' : matches.length === 1 ? 'medio' : 'bajo'
  const mine = tokens(title)
  let similarTo: string | null = null
  for (const t of ownTitles) {
    const other = tokens(t)
    const inter = [...mine].filter((w) => other.has(w)).length
    const union = new Set([...mine, ...other]).size
    if (union > 0 && inter / union >= 0.7) {
      similarTo = t
      break
    }
  }
  return { length: [...title].length, long: [...title].length > TITLE_VISIBLE, matches, fit, similarTo }
}

/** Las etiquetas sugeridas que caben en YouTube, marcando las que usan los outliers. */
export function checkTags(tags: string[], tagWords: Keyword[]) {
  const picked = tagsToCopy(tags, 20)
  const keys = new Map(tagWords.map((k) => [k.key, k]))
  return {
    tags: picked.map((t) => ({ text: t, word: keys.get(normalizeText(t.toLowerCase().replace(/\s+/g, ' ').trim())) ?? null })),
    chars: tagChars(picked),
    limit: TAG_CHAR_LIMIT,
  }
}
