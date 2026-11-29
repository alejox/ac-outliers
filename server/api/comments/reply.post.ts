import { MAX_REPLY_CHARS, REPLY_LIMIT_PER_DAY } from '~~/shared/comments'

/** Publica en YouTube la respuesta que escribiste (o editaste). 50 unidades de cuota. */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ commentId?: string; videoId?: string; text?: string; drafted?: boolean }>(event)
  const text = String(body.text ?? '').trim()
  const commentId = String(body.commentId ?? '')
  if (!commentId || !text) throw createError({ statusCode: 400, message: 'Falta el comentario o el texto de la respuesta.' })
  if (text.length > MAX_REPLY_CHARS) throw createError({ statusCode: 400, message: `La respuesta pasa de ${MAX_REPLY_CHARS} caracteres.` })
  if (appMode() === 'demo') return { ok: true, replyId: `demo-${Date.now()}`, repliesToday: 1 }

  const user = await commentsUser(event)
  if (!canComment(user)) throw createError({ statusCode: 403, message: 'Falta el permiso para comentar. Pulsa “Dar permiso para responder”.' })
  const today = await dbCountRepliesToday(user.id)
  if (today >= REPLY_LIMIT_PER_DAY) {
    throw createError({ statusCode: 429, message: `Llegaste al tope de ${REPLY_LIMIT_PER_DAY} respuestas en 24 horas. Cada una gasta cuota compartida de YouTube.` })
  }
  const token = await userAccessToken(user)
  const replyId = await postReply(token, commentId, text)
  await dbLogReply({ userId: user.id, commentId, replyId, videoId: String(body.videoId ?? ''), text, drafted: Boolean(body.drafted) }).catch(() => {})
  return { ok: true, replyId, repliesToday: today + 1 }
})
