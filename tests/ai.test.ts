import { describe, expect, it } from 'vitest'
import { geminiBody, geminiText, pickProvider } from '../shared/ai'

describe('proveedor de IA', () => {
  it('prefiere Gemini y cae en Anthropic', () => {
    expect(pickProvider({ gemini: 'g', anthropic: 'a' })).toBe('gemini')
    expect(pickProvider({ anthropic: 'a' })).toBe('anthropic')
    expect(pickProvider({})).toBeNull()
  })
  it('arma el pedido de Gemini', () => {
    const b = geminiBody('reglas', 'comentario')
    expect(b.system_instruction.parts[0]!.text).toBe('reglas')
    expect(b.contents[0]!.parts[0]!.text).toBe('comentario')
  })
  it('lee el texto y omite los pensamientos', () => {
    const res = { candidates: [{ content: { parts: [{ text: 'pienso…', thought: true }, { text: 'Sí, funciona en Mac.' }] } }] }
    expect(geminiText(res)).toBe('Sí, funciona en Mac.')
    expect(geminiText({ candidates: [] })).toBe('')
    expect(geminiText(null)).toBe('')
  })
})
