import {
  assistantPrompt,
  checkTags,
  checkTitle,
  cleanIdeas,
  cleanOptimize,
  parseJson,
  type AssistantMode,
  type OptimizeInput,
} from '~~/shared/assistant'

const cut = (v: unknown, n: number) => String(v ?? '').slice(0, n)

/**
 * Asistente con IA (prueba cerrada). La IA propone; la respuesta vuelve con la revisión de cada
 * propuesta contra tus datos (frases de outliers, largo, parecido con tus títulos).
 * mode=optimize: títulos, descripción, etiquetas y texto de miniatura para un video tuyo o una idea.
 * mode=ideas: ideas para tu próximo video, apoyadas en outliers reales.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody<Record<string, unknown>>(event)
  const mode: AssistantMode = body.mode === 'ideas' ? 'ideas' : 'optimize'
  const searchTerms = (Array.isArray(body.searchTerms) ? body.searchTerms : []).map((t) => cut(t, 80)).slice(0, 20)

  const demo = appMode() === 'demo'
  const user = demo ? null : await assistantUser(event)
  const { ctx, videos, ownTitles } = demo ? demoAssistantContext() : await assistantContext(user!, searchTerms)

  let input: OptimizeInput | undefined
  if (mode === 'optimize') {
    const videoId = cut(body.videoId, 20)
    input = { title: cut(body.title, 120), about: cut(body.about, 600) }
    if (videoId && !demo) {
      // Un video tuyo: se leen su título, descripción y etiquetas actuales (1 unidad de cuota).
      const text = await fetchVideoText(videoId)
      if (text) input = { ...input, title: input.title || text.title, description: text.description, tags: text.tags }
    } else if (videoId) {
      input.title ||= videos.get(videoId)?.title ?? ''
    }
    if (!input.title && !input.about) throw createError({ statusCode: 400, message: 'Escribe de qué trata el video o elige uno tuyo.' })
  }

  const { system, user: prompt } = assistantPrompt(mode, ctx, input)
  let raw: string
  if (demo) raw = demoAssistantAnswer(mode, ctx)
  else {
    await spendAi(user!.id, `assistant-${mode}`)
    raw = await aiComplete(system, prompt, { json: true, maxTokens: 4096 })
  }
  const parsed = parseJson(raw)
  const others = ownTitles.filter((t) => t !== input?.title)

  if (mode === 'ideas') {
    const result = cleanIdeas(parsed, new Set(videos.keys()))
    if (!result) throw createError({ statusCode: 502, message: 'La IA respondió algo que no se pudo leer. Vuelve a intentar.' })
    return {
      mode,
      ideas: result.ideas.map((i) => ({
        ...i,
        check: checkTitle(i.title, ctx.titleWords, ownTitles),
        basedOn: i.basedOn.map((id) => {
          const v = videos.get(id)!
          return { id, title: v.title, channel: v.channelTitle, score: v.score, thumbnailUrl: v.thumbnailUrl, channelId: v.channelId }
        }),
      })),
      context: { niche: ctx.niche.length, words: ctx.titleWords.length },
    }
  }

  const result = cleanOptimize(parsed)
  if (!result) throw createError({ statusCode: 502, message: 'La IA respondió algo que no se pudo leer. Vuelve a intentar.' })
  return {
    mode,
    current: input!.title ? { text: input!.title, check: checkTitle(input!.title, ctx.titleWords) } : null,
    titles: result.titles.map((t) => ({ ...t, check: checkTitle(t.text, ctx.titleWords, others) })),
    description: result.description,
    tags: checkTags(result.tags, ctx.tagWords),
    thumbnailTexts: result.thumbnailTexts,
    notes: result.notes,
    context: { niche: ctx.niche.length, words: ctx.titleWords.length },
  }
})
