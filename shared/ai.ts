// Proveedores de IA para los borradores. Gemini (Google) es el principal; Anthropic queda como
// alternativa si solo está su clave. Aquí solo se arma el pedido y se lee la respuesta.

export type AiProvider = 'gemini' | 'anthropic'

/** Cuál usar según las claves que haya. null si no hay ninguna. */
export function pickProvider(keys: { gemini?: string; anthropic?: string }): AiProvider | null {
  if (keys.gemini) return 'gemini'
  if (keys.anthropic) return 'anthropic'
  return null
}

/** Cuerpo para generateContent de la API de Gemini. */
export function geminiBody(system: string, user: string, opts: { maxTokens?: number; json?: boolean } = {}) {
  return {
    system_instruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: {
      maxOutputTokens: opts.maxTokens ?? 1024,
      temperature: 0.7,
      ...(opts.json ? { responseMimeType: 'application/json' } : {}),
    },
  }
}

/** El texto de la respuesta de Gemini, o '' si no trae (bloqueo de seguridad, sin candidatos). */
export function geminiText(res: unknown): string {
  const candidates = (res as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] })?.candidates
  const parts = candidates?.[0]?.content?.parts ?? []
  return parts
    .filter((p) => !p.thought)
    .map((p) => p.text ?? '')
    .join('')
    .trim()
}
