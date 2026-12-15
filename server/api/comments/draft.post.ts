import { MAX_REPLY_CHARS } from '~~/shared/comments'

const cut = (v: unknown, n: number) => String(v ?? '').slice(0, n)

/** Un borrador de respuesta con IA. No publica nada: el texto vuelve a la app para que lo edites. */
export default defineEventHandler(async (event) => {
  const body = await readBody<Record<string, unknown>>(event)
  const input = {
    channelTitle: '',
    videoTitle: cut(body.videoTitle, 200),
    author: cut(body.author, 80),
    comment: cut(body.comment, 2000),
    thread: (Array.isArray(body.thread) ? body.thread : []).slice(0, 5).map((t) => cut(t, 400)),
    examples: (Array.isArray(body.examples) ? body.examples : []).slice(0, 8).map((t) => cut(t, 400)),
    hint: cut(body.hint, 300),
  }
  if (!input.comment.trim()) throw createError({ statusCode: 400, message: 'Falta el comentario.' })
  if (appMode() === 'demo') return { draft: demoDraft(input.comment) }
  const user = await commentsUser(event)
  input.channelTitle = user.channelTitle ?? ''
  await spendAi(user.id, 'draft')
  const draft = await aiDraft(input)
  return { draft: draft?.slice(0, MAX_REPLY_CHARS) ?? null }
})
