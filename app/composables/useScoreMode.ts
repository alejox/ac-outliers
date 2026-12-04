import type { ScoreMode } from '~~/shared/outliers'

const KEY = 'ac-score-mode'

/**
 * Qué mide el score en toda la app: frente al canal (por defecto) o frente a sus suscriptores.
 * Se recuerda en este navegador.
 */
export function useScoreMode() {
  const mode = useState<ScoreMode>('score-mode', () => 'channel')
  if (import.meta.client) {
    onMounted(() => {
      try {
        const saved = localStorage.getItem(KEY)
        if (saved === 'reach' || saved === 'channel') mode.value = saved
      } catch {
        // Sin almacenamiento: queda el de por defecto.
      }
    })
  }
  function set(next: ScoreMode) {
    mode.value = next
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // Sin almacenamiento: dura hasta recargar.
    }
  }
  return { mode, set }
}
