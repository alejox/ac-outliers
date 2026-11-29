// Comentarios de tu canal (versión de prueba): qué falta responder, qué es pregunta y cómo se arma
// el pedido a la IA para un borrador. La IA solo propone: la respuesta sale cuando tú la envías.

/** Tope de respuestas por día y por persona: cada una cuesta 50 unidades de la cuota compartida. */
export const REPLY_LIMIT_PER_DAY = 30
/** Lo que gasta cada acción de la cuota de la YouTube Data API. */
export const QUOTA = { list: 1, reply: 50 } as const
/** Largo máximo que permite el cuadro de respuesta (YouTube admite más, pero una respuesta larga no se lee). */
export const MAX_REPLY_CHARS = 1500

export const COMMENT_SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl'

export interface CommentReply {
  id: string
  authorName: string
  authorChannelId: string | null
  text: string
  publishedAt: string
  likeCount: number
}

export interface CommentThread {
  /** ID del hilo. */
  id: string
  /** ID del comentario principal: es a este al que se responde. */
  commentId: string
  videoId: string
  authorName: string
  authorAvatar: string | null
  authorChannelId: string | null
  text: string
  publishedAt: string
  likeCount: number
  replyCount: number
  /** Las respuestas que YouTube trae con el hilo (hasta 5). */
  replies: CommentReply[]
  canReply: boolean
}

export type CommentFilter = 'pending' | 'questions' | 'outliers' | 'all'

const QUESTION_START =
  /^(c[oó]mo|qu[eé]|cu[aá]l(es)?|cu[aá]nto|d[oó]nde|cu[aá]ndo|por ?qu[eé]|para qu[eé]|se puede|alguien sabe|sirve|funciona|tienes|hay|puedes|podr[ií]as|how|what|which|where|when|why|can|does|is there|do you)\b/i

/** ¿Es una pregunta? Signos de interrogación o una frase que empieza como pregunta. */
export function isQuestion(text: string): boolean {
  const t = text.trim()
  if (/[?¿]/.test(t)) return true
  return t
    .split(/[.!\n]+/)
    .map((s) => s.trim())
    .some((s) => QUESTION_START.test(s))
}

/** ¿El canal ya respondió en este hilo? Los comentarios del propio canal cuentan como respondidos. */
export function isAnswered(thread: CommentThread, channelId: string): boolean {
  if (thread.authorChannelId === channelId) return true
  return thread.replies.some((r) => r.authorChannelId === channelId)
}

export function filterThreads(
  threads: CommentThread[],
  filter: CommentFilter,
  ctx: { channelId: string; outlierVideoIds: Set<string>; sentIds?: Set<string> },
): CommentThread[] {
  const pending = (t: CommentThread) => !isAnswered(t, ctx.channelId) && !ctx.sentIds?.has(t.commentId)
  switch (filter) {
    case 'pending':
      return threads.filter(pending)
    case 'questions':
      return threads.filter((t) => pending(t) && isQuestion(t.text))
    case 'outliers':
      return threads.filter((t) => pending(t) && ctx.outlierVideoIds.has(t.videoId))
    default:
      return threads
  }
}

/** Tus últimas respuestas, para que la IA copie tu forma de escribir. */
export function pastReplies(threads: CommentThread[], channelId: string, max = 8): string[] {
  return threads
    .flatMap((t) => t.replies)
    .filter((r) => r.authorChannelId === channelId && r.text.trim().length >= 8)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, max)
    .map((r) => r.text.trim().slice(0, 400))
}

export interface DraftInput {
  channelTitle: string
  videoTitle: string
  author: string
  comment: string
  /** Respuestas anteriores del canal en el mismo hilo, si hay. */
  thread: string[]
  examples: string[]
  /** Indicación opcional de quien responde: "más corto", "invítalo al Discord"… */
  hint?: string
}

/** El pedido a la IA. Pide una respuesta corta, en el idioma del comentario y sin inventar datos. */
export function draftPrompt(d: DraftInput): { system: string; user: string } {
  const system = [
    `Redactas borradores de respuesta a comentarios de YouTube para el creador del canal "${d.channelTitle}".`,
    'El creador revisa y edita cada borrador antes de publicarlo con su nombre.',
    'Reglas:',
    '- Responde en el mismo idioma del comentario.',
    '- De 1 a 3 frases. Natural, cercano y concreto, como escribiría el creador.',
    '- Si es una pregunta, respóndela solo con lo que se deduce del título del video y del hilo. Si no hay datos suficientes, dilo con honestidad y propone cómo seguir (por ejemplo, que lo cubrirás o que dé más detalles).',
    '- No inventes datos, precios, fechas ni enlaces. No prometas nada.',
    '- Nada de frases de plantilla ("¡Gracias por tu comentario!") ni más de un emoji.',
    '- Si el comentario es ofensivo o spam, responde solo: [NO RESPONDER].',
    '- Devuelve únicamente el texto de la respuesta, sin comillas ni explicaciones.',
  ].join('\n')
  const parts = [
    `Video: ${d.videoTitle}`,
    `Comentario de ${d.author}:\n${d.comment}`,
  ]
  if (d.thread.length > 0) parts.push(`Lo que ya respondió el canal en este hilo:\n${d.thread.map((t) => `- ${t}`).join('\n')}`)
  if (d.examples.length > 0) parts.push(`Así suele responder el creador (copia su tono, no su contenido):\n${d.examples.map((t) => `- ${t}`).join('\n')}`)
  if (d.hint?.trim()) parts.push(`Indicación del creador para este borrador: ${d.hint.trim().slice(0, 300)}`)
  return { system, user: parts.join('\n\n') }
}

/** Limpia lo que devuelve la IA. null si decidió que no conviene responder. */
export function cleanDraft(text: string): string | null {
  const t = text.trim().replace(/^["“”']+|["“”']+$/g, '').trim()
  if (!t || /\[NO RESPONDER\]/i.test(t)) return null
  return t.slice(0, MAX_REPLY_CHARS)
}
