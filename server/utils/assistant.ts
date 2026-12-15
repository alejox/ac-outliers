import { createError, type H3Event } from 'h3'
import type { AssistantContext, ContextVideo } from '~~/shared/assistant'
import { outlierKeywords } from '~~/shared/keywords'
import { refreshAges, scoreVideos, type ScoredVideo } from '~~/shared/outliers'

/** Quien puede usar el Asistente mientras es prueba cerrada (los mismos de Comentarios). */
export async function assistantUser(event: H3Event): Promise<AppUser> {
  const userId = readSession(event)
  const user = userId ? await dbGetUser(userId) : null
  if (!user) throw createError({ statusCode: 401, message: 'Entra con Google para usar el Asistente.' })
  if (!commentsAllowed(user)) throw createError({ statusCode: 403, message: 'El Asistente está en prueba y todavía no está abierto para tu cuenta.' })
  return user
}

const toCtx = (v: ScoredVideo, channel: string): ContextVideo => ({
  id: v.id,
  title: v.title,
  channel,
  score: v.score === null ? null : Math.round(v.score * 10) / 10,
  views: v.views,
  ageDays: v.ageDays,
})

/**
 * Lo que la IA necesita saber: tus videos, los outliers de tus canales y temas, y las frases que
 * comparten. Lee lo guardado: no gasta cuota de YouTube.
 */
export async function assistantContext(
  user: AppUser,
  searchTerms: string[],
): Promise<{ ctx: AssistantContext; videos: Map<string, ScoredVideo & { channelTitle: string }>; ownTitles: string[] }> {
  const [list, previous, channels, topics] = await Promise.all([
    dbListVideos(user.id),
    dbListPreviousReadings(),
    dbListChannels(user.id),
    dbListTopics(user.id),
  ])
  const names = new Map(channels.map((c) => [c.id, c.title]))
  const mineId = user.channelId ?? channels.find((c) => c.isMine)?.id ?? null
  const mine = channels.find((c) => c.id === mineId)
  const scored = scoreVideos(list, new Date(), previous)
  const all = new Map<string, ScoredVideo & { channelTitle: string }>()
  for (const v of scored) all.set(v.id, { ...v, channelTitle: names.get(v.channelId) ?? '' })
  for (const t of topics) {
    const topicNames = new Map((t.results?.channels ?? []).map((c) => [c.id, c.title]))
    for (const v of refreshAges(t.results?.videos ?? [])) {
      if (!all.has(v.id)) all.set(v.id, { ...v, channelTitle: topicNames.get(v.channelId) ?? '' })
    }
  }
  const tags = await dbListVideoTags(scored.map((v) => v.id))
  const withTags = [...all.values()].map((v) => ({ id: v.id, title: v.title, score: v.score, tags: tags.get(v.id) ?? v.tags ?? null }))

  const own = [...all.values()].filter((v) => v.channelId === mineId && !v.isShort)
  const niche = [...all.values()]
    .filter((v) => v.channelId !== mineId && v.score !== null && v.score >= 2 && v.ageDays <= 365)
    .sort((a, b) => b.score! - a.score!)
    .slice(0, 30)
  const ctx: AssistantContext = {
    channelTitle: mine?.title ?? user.channelTitle ?? 'Mi canal',
    subscribers: mine?.subscriberCount ?? null,
    recent: [...own].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 10).map((v) => toCtx(v, 'Tú')),
    best: own.filter((v) => v.score !== null).sort((a, b) => b.score! - a.score!).slice(0, 5).map((v) => toCtx(v, 'Tú')),
    niche: niche.map((v) => toCtx(v, v.channelTitle)),
    titleWords: outlierKeywords(withTags, 'titles', { limit: 15 }),
    tagWords: outlierKeywords(withTags, 'tags', { limit: 20 }),
    searchTerms: searchTerms.slice(0, 20),
  }
  return { ctx, videos: all, ownTitles: own.map((v) => v.title) }
}
