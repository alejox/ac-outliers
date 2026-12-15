import { createError, type H3Event } from 'h3'
import { geminiBody, geminiText, pickProvider } from '~~/shared/ai'
import { AI_LIMIT_PER_DAY } from '~~/shared/assistant'
import { cleanDraft, COMMENT_SCOPE, draftPrompt, type CommentThread, type DraftInput } from '~~/shared/comments'

/** Quién puede usar Comentarios mientras es una prueba: el dueño y los correos de la lista. */
export function commentsAllowed(user: AppUser): boolean {
  if (user.isOwner) return true
  const list = useRuntimeConfig().commentsBetaEmails
  return list
    .split(',')
    .map((e: string) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(user.email.toLowerCase())
}

export const canComment = (user: AppUser) => (user.scopes ?? '').split(/\s+/).includes(COMMENT_SCOPE)
const aiProvider = () => {
  const c = useRuntimeConfig()
  return pickProvider({ gemini: c.geminiApiKey, anthropic: c.anthropicApiKey })
}
export const aiConfigured = () => aiProvider() !== null

/** El usuario de la sesión, si puede usar Comentarios. */
export async function commentsUser(event: H3Event): Promise<AppUser> {
  const userId = readSession(event)
  const user = userId ? await dbGetUser(userId) : null
  if (!user) throw createError({ statusCode: 401, message: 'Entra con Google para ver los comentarios de tu canal.' })
  if (!commentsAllowed(user)) throw createError({ statusCode: 403, message: 'Comentarios está en prueba y todavía no está abierto para tu cuenta.' })
  if (!user.channelId) throw createError({ statusCode: 404, message: 'Tu cuenta de Google no tiene un canal de YouTube.' })
  return user
}

export async function userAccessToken(user: AppUser): Promise<string> {
  const refresh = user.refreshTokenEnc ? decryptSecret(user.refreshTokenEnc) : null
  if (!refresh) throw createError({ statusCode: 401, message: 'Falta el permiso de Google. Sal y vuelve a entrar con Google.' })
  return (await refreshAccessToken(refresh)).access_token
}

const toReply = (c: any) => ({
  id: c.id,
  authorName: c.snippet?.authorDisplayName ?? '',
  authorChannelId: c.snippet?.authorChannelId?.value ?? null,
  text: c.snippet?.textOriginal ?? c.snippet?.textDisplay ?? '',
  publishedAt: c.snippet?.publishedAt ?? '',
  likeCount: Number(c.snippet?.likeCount ?? 0),
})

/** Los 100 comentarios más recientes del canal, con sus respuestas. 1 unidad de cuota. */
export async function fetchCommentThreads(channelId: string, token: string): Promise<CommentThread[]> {
  try {
    const res = await $fetch<{ items?: any[] }>('https://www.googleapis.com/youtube/v3/commentThreads', {
      query: { part: 'snippet,replies', allThreadsRelatedToChannelId: channelId, maxResults: 100, order: 'time', textFormat: 'plainText' },
      headers: { Authorization: `Bearer ${token}` },
    })
    return (res.items ?? []).map((item) => {
      const top = item.snippet?.topLevelComment
      return {
        id: item.id,
        commentId: top?.id ?? item.id,
        videoId: item.snippet?.videoId ?? '',
        authorName: top?.snippet?.authorDisplayName ?? '',
        authorAvatar: top?.snippet?.authorProfileImageUrl ?? null,
        authorChannelId: top?.snippet?.authorChannelId?.value ?? null,
        text: top?.snippet?.textOriginal ?? top?.snippet?.textDisplay ?? '',
        publishedAt: top?.snippet?.publishedAt ?? '',
        likeCount: Number(top?.snippet?.likeCount ?? 0),
        replyCount: Number(item.snippet?.totalReplyCount ?? 0),
        replies: (item.replies?.comments ?? []).map(toReply),
        canReply: item.snippet?.canReply !== false,
      }
    })
  } catch (err: any) {
    const reason = err?.data?.error?.errors?.[0]?.reason
    throw createError({
      statusCode: err?.status === 403 ? 403 : 502,
      message:
        reason === 'commentsDisabled'
          ? 'Tu canal tiene los comentarios desactivados.'
          : reason === 'quotaExceeded'
            ? 'Se acabó la cuota de YouTube de hoy. Vuelve a intentar mañana.'
            : `YouTube no entregó los comentarios: ${err?.data?.error?.message ?? 'error desconocido'}.`,
    })
  }
}

/** Publica una respuesta a un comentario. 50 unidades de cuota. Devuelve el ID de la respuesta. */
export async function postReply(token: string, parentId: string, text: string): Promise<string> {
  try {
    const res = await $fetch<{ id: string }>('https://www.googleapis.com/youtube/v3/comments', {
      method: 'POST',
      query: { part: 'snippet' },
      headers: { Authorization: `Bearer ${token}` },
      body: { snippet: { parentId, textOriginal: text } },
    })
    return res.id
  } catch (err: any) {
    const reason = err?.data?.error?.errors?.[0]?.reason
    throw createError({
      statusCode: err?.status === 403 ? 403 : 502,
      message:
        reason === 'insufficientPermissions' || err?.status === 401
          ? 'Falta el permiso para comentar. Pulsa “Dar permiso para responder”.'
          : reason === 'quotaExceeded'
            ? 'Se acabó la cuota de YouTube de hoy. La respuesta no se envió.'
            : `YouTube no publicó la respuesta: ${err?.data?.error?.message ?? 'error desconocido'}.`,
    })
  }
}

/** Un texto de la IA (Gemini, o Anthropic si solo está esa clave). `json`: pide la respuesta en JSON. */
export async function aiComplete(system: string, user: string, opts: { json?: boolean; maxTokens?: number } = {}): Promise<string> {
  const c = useRuntimeConfig()
  const provider = aiProvider()
  if (!provider) throw createError({ statusCode: 400, message: 'La IA no está configurada todavía.' })
  try {
    if (provider === 'gemini') {
      const res = await $fetch(`https://generativelanguage.googleapis.com/v1beta/models/${c.geminiModel}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': c.geminiApiKey },
        body: geminiBody(system, user, opts),
        timeout: 60_000,
      })
      return geminiText(res)
    }
    const res = await $fetch<{ content?: { type: string; text?: string }[] }>('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': c.anthropicApiKey, 'anthropic-version': '2023-06-01' },
      body: { model: c.anthropicModel, max_tokens: opts.maxTokens ?? 1024, system, messages: [{ role: 'user', content: user }] },
      timeout: 60_000,
    })
    return (res.content ?? []).map((x) => x.text ?? '').join('')
  } catch (err: any) {
    const status = err?.status ?? err?.statusCode
    throw createError({
      statusCode: 502,
      message:
        status === 429
          ? 'La IA llegó a su límite gratuito por ahora. Prueba en un rato.'
          : `La IA no respondió: ${err?.data?.error?.message ?? err?.message ?? 'error desconocido'}.`,
    })
  }
}

/** Un borrador de respuesta. null si la IA decidió que no conviene responder. */
export async function aiDraft(input: DraftInput): Promise<string | null> {
  const { system, user } = draftPrompt(input)
  return cleanDraft(await aiComplete(system, user, { maxTokens: 1024 }))
}

/** Cuenta un pedido a la IA y frena si la persona pasó el tope del día. */
export async function spendAi(userId: string, kind: string) {
  const used = await dbCountAiToday(userId)
  if (used >= AI_LIMIT_PER_DAY) {
    throw createError({ statusCode: 429, message: `Llegaste al tope de ${AI_LIMIT_PER_DAY} pedidos a la IA en 24 horas.` })
  }
  await dbLogAi(userId, kind)
}
