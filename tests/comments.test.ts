import { describe, expect, it } from 'vitest'
import { cleanDraft, draftPrompt, filterThreads, isAnswered, isQuestion, pastReplies, type CommentThread } from '../shared/comments'

const ME = 'UCme'
const t = (id: string, text: string, opts: Partial<CommentThread> = {}): CommentThread => ({
  id,
  commentId: `c-${id}`,
  videoId: 'v1',
  authorName: 'Ana',
  authorAvatar: null,
  authorChannelId: 'UCana',
  text,
  publishedAt: '2026-11-28T10:00:00Z',
  likeCount: 0,
  replyCount: 0,
  replies: [],
  canReply: true,
  ...opts,
})
const reply = (text: string, authorChannelId: string | null, publishedAt = '2026-11-28T12:00:00Z') => ({
  id: text, authorName: 'x', authorChannelId, text, publishedAt, likeCount: 0,
})

describe('isQuestion', () => {
  it('reconoce preguntas con y sin signos', () => {
    expect(isQuestion('¿Sirve en Mac?')).toBe(true)
    expect(isQuestion('Como lo instalo en Linux')).toBe(true)
    expect(isQuestion('Buen video. Funciona con OBS 30')).toBe(true)
    expect(isQuestion('Excelente video, gracias')).toBe(false)
    expect(isQuestion('Comoooo me encantó')).toBe(false)
  })
})

describe('filtros', () => {
  const threads = [
    t('a', '¿Sirve en Mac?'),
    t('b', 'Gracias crack', { replies: [reply('De nada!', ME)] }),
    t('c', 'Muy bueno', { videoId: 'hot' }),
    t('d', 'Mi propio comentario fijado', { authorChannelId: ME }),
  ]
  const ctx = { channelId: ME, outlierVideoIds: new Set(['hot']) }
  it('pendientes: sin respuesta del canal ni comentarios propios', () => {
    expect(isAnswered(threads[1]!, ME)).toBe(true)
    expect(filterThreads(threads, 'pending', ctx).map((x) => x.id)).toEqual(['a', 'c'])
  })
  it('preguntas y outliers', () => {
    expect(filterThreads(threads, 'questions', ctx).map((x) => x.id)).toEqual(['a'])
    expect(filterThreads(threads, 'outliers', ctx).map((x) => x.id)).toEqual(['c'])
  })
  it('quita los que acabas de responder', () => {
    expect(filterThreads(threads, 'pending', { ...ctx, sentIds: new Set(['c-a']) }).map((x) => x.id)).toEqual(['c'])
  })
})

describe('borradores', () => {
  it('toma tus respuestas recientes como ejemplo de tono', () => {
    const threads = [
      t('a', 'x', { replies: [reply('Viejo: gracias por verlo', ME, '2026-11-01T00:00:00Z'), reply('No soy yo', 'UCotro')] }),
      t('b', 'y', { replies: [reply('Nuevo: sí, en Mac también funciona', ME, '2026-11-20T00:00:00Z'), reply('ok', ME)] }),
    ]
    expect(pastReplies(threads, ME)).toEqual(['Nuevo: sí, en Mac también funciona', 'Viejo: gracias por verlo'])
  })
  it('arma el pedido con el video, el comentario, el tono y la indicación', () => {
    const p = draftPrompt({ channelTitle: 'alejoxcode', videoTitle: 'Plugin de OBS', author: 'Ana', comment: '¿Sirve en Mac?', thread: [], examples: ['Sí, claro'], hint: 'invítala al Discord' })
    expect(p.system).toContain('alejoxcode')
    expect(p.user).toContain('Plugin de OBS')
    expect(p.user).toContain('Sí, claro')
    expect(p.user).toContain('invítala al Discord')
  })
  it('limpia la respuesta y respeta [NO RESPONDER]', () => {
    expect(cleanDraft('"Sí, funciona en Mac."')).toBe('Sí, funciona en Mac.')
    expect(cleanDraft('[NO RESPONDER]')).toBeNull()
  })
})
