import { describe, expect, it } from 'vitest'
import { applyFilters, defaultFilters } from '../shared/filters'
import { reachOf, withScoreMode } from '../shared/outliers'
import { daysAgo, scored, video } from './helpers'

describe('alcance (vistas ÷ suscriptores)', () => {
  it('se mide solo con suscriptores visibles y videos de hasta 90 días', () => {
    expect(reachOf({ views: 5000, ageDays: 10 }, 1000)).toBe(5)
    expect(reachOf({ views: 5000, ageDays: 10 }, null)).toBeNull()
    expect(reachOf({ views: 5000, ageDays: 10 }, 0)).toBeNull()
    expect(reachOf({ views: 5000, ageDays: 200 }, 1000)).toBeNull()
  })

  const list = scored([
    ...Array.from({ length: 8 }, (_, i) => video({ views: 1000, publishedAt: daysAgo(10 + i) })),
    video({ id: 'big', views: 20000, publishedAt: daysAgo(5) }),
  ])
  const subs = new Map([['c1', 4000]])

  it('pone en score el que se elige y conserva los dos', () => {
    const byChannel = withScoreMode(list, subs, 'channel')
    const big = byChannel.find((v) => v.id === 'big')!
    expect(big.score).toBe(big.channelScore)
    expect(big.reach).toBe(5)
    const byReach = withScoreMode(byChannel, subs, 'reach')
    const big2 = byReach.find((v) => v.id === 'big')!
    expect(big2.score).toBe(5)
    expect(big2.channelScore).toBe(big.channelScore)
    // Volver a 'channel' recupera el score original aunque se aplique sobre el resultado.
    expect(withScoreMode(byReach, subs, 'channel').find((v) => v.id === 'big')!.score).toBe(big.channelScore)
  })

  it('filtra "canal pequeño, video grande" y ordena por alcance', () => {
    const all = withScoreMode(list, subs, 'channel')
    const f = defaultFilters({ minScore: 0, periodDays: 0, smallBig: true })
    expect(applyFilters(all, f, subs).map((v) => v.id)).toEqual(['big'])
    const byReach = applyFilters(all, defaultFilters({ minScore: 0, periodDays: 0, sort: 'reach' }), subs)
    expect(byReach[0]!.id).toBe('big')
  })
})
