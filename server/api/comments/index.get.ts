import { QUOTA, REPLY_LIMIT_PER_DAY } from '~~/shared/comments'
import { scoreVideos } from '~~/shared/outliers'

/**
 * Comentarios recientes de tu canal (versión de prueba), con los datos de tus videos para saber
 * cuáles son outliers. 1 unidad de cuota por cada carga.
 */
export default defineEventHandler(async (event) => {
  if (appMode() === 'demo') return demoComments()
  const user = await commentsUser(event)
  const token = await userAccessToken(user)
  const [threads, list, previous, repliesToday] = await Promise.all([
    fetchCommentThreads(user.channelId!, token),
    dbListVideos(user.id),
    dbListPreviousReadings(),
    dbCountRepliesToday(user.id),
  ])
  const own = scoreVideos(list, new Date(), previous).filter((v) => v.channelId === user.channelId)
  return {
    channelId: user.channelId!,
    channelTitle: user.channelTitle ?? '',
    access: { canReply: canComment(user), ai: aiConfigured(), repliesToday, limit: REPLY_LIMIT_PER_DAY, quota: QUOTA },
    threads,
    videos: Object.fromEntries(own.map((v) => [v.id, { title: v.title, thumbnailUrl: v.thumbnailUrl, score: v.score }])),
  }
})
