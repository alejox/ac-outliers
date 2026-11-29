<script setup lang="ts">
import { draftPrompt, filterThreads, isQuestion, MAX_REPLY_CHARS, pastReplies, type CommentFilter, type CommentThread } from '~~/shared/comments'

type Inbox = {
  channelId: string
  channelTitle: string
  access: { canReply: boolean; ai: boolean; repliesToday: number; limit: number; quota: { list: number; reply: number } }
  threads: CommentThread[]
  videos: Record<string, { title: string; thumbnailUrl: string | null; score: number | null }>
}

const props = defineProps<{ isDemo: boolean }>()

const { data, pending, error, refresh } = await useFetch<Inbox>('/api/comments', { lazy: true, server: false })
const messageOf = (err: any) => err?.data?.message ?? 'Algo falló. Vuelve a intentar.'

const filter = ref<CommentFilter>('pending')
/** Comentarios que respondiste en esta sesión: salen de pendientes sin volver a cargar. */
const sent = ref<Record<string, string>>({})
const sentIds = computed(() => new Set(Object.keys(sent.value)))
const repliesToday = ref(0)
watch(data, (d) => d && (repliesToday.value = d.access.repliesToday), { immediate: true })

const outlierIds = computed(
  () => new Set(Object.entries(data.value?.videos ?? {}).filter(([, v]) => (v.score ?? 0) >= 2).map(([id]) => id)),
)
const ctx = computed(() => ({ channelId: data.value?.channelId ?? '', outlierVideoIds: outlierIds.value, sentIds: sentIds.value }))
const counts = computed(() => {
  const threads = data.value?.threads ?? []
  return {
    pending: filterThreads(threads, 'pending', ctx.value).length,
    questions: filterThreads(threads, 'questions', ctx.value).length,
    outliers: filterThreads(threads, 'outliers', ctx.value).length,
    all: threads.length,
  }
})
const shown = computed(() => {
  const list = filterThreads(data.value?.threads ?? [], filter.value, ctx.value)
  // Con todo pendiente, primero lo que más gente apoyó (likes) y luego lo más nuevo.
  return filter.value === 'all' ? list : [...list].sort((a, b) => b.likeCount - a.likeCount || b.publishedAt.localeCompare(a.publishedAt))
})
const FILTERS: { key: CommentFilter; label: string }[] = [
  { key: 'pending', label: 'Sin responder' },
  { key: 'questions', label: 'Preguntas' },
  { key: 'outliers', label: 'En tus outliers' },
  { key: 'all', label: 'Todos' },
]
const examples = computed(() => (data.value ? pastReplies(data.value.threads, data.value.channelId) : []))
const atLimit = computed(() => !!data.value && repliesToday.value >= data.value.access.limit)
const permissionHref = '/api/auth/google?permiso=comentarios&next=/?seccion=comentarios'

// Un solo cuadro de respuesta abierto a la vez.
const open = ref<string | null>(null)
const text = ref('')
const hint = ref('')
const drafted = ref(false)
const drafting = ref(false)
const sending = ref(false)
const problem = ref('')
const noReply = ref(false)

function start(t: CommentThread, withAi: boolean) {
  open.value = t.commentId
  copiedFor.value = null
  text.value = ''
  hint.value = ''
  drafted.value = false
  problem.value = ''
  noReply.value = false
  if (withAi) void draft(t)
}

async function draft(t: CommentThread) {
  drafting.value = true
  problem.value = ''
  noReply.value = false
  try {
    const res = await $fetch<{ draft: string | null }>('/api/comments/draft', {
      method: 'POST',
      body: {
        videoTitle: data.value?.videos[t.videoId]?.title ?? '',
        author: t.authorName,
        comment: t.text,
        thread: t.replies.filter((r) => r.authorChannelId === data.value?.channelId).map((r) => r.text),
        examples: examples.value,
        hint: hint.value,
      },
    })
    if (res.draft) {
      text.value = res.draft
      drafted.value = true
    } else {
      noReply.value = true
    }
  } catch (err) {
    problem.value = messageOf(err)
  } finally {
    drafting.value = false
  }
}

// Sin clave de la API: el pedido se copia para pegarlo en Claude (con tu plan) y traer la respuesta aquí.
const copiedFor = ref<string | null>(null)
async function copyForClaude(t: CommentThread) {
  if (open.value !== t.commentId) start(t, false)
  problem.value = ''
  const { system, user } = draftPrompt({
    channelTitle: data.value?.channelTitle ?? '',
    videoTitle: data.value?.videos[t.videoId]?.title ?? '',
    author: t.authorName,
    comment: t.text,
    thread: t.replies.filter((r) => r.authorChannelId === data.value?.channelId).map((r) => r.text),
    examples: examples.value,
    hint: hint.value,
  })
  try {
    await navigator.clipboard.writeText(`${system}\n\n${user}`)
    copiedFor.value = t.commentId
    drafted.value = true
  } catch {
    problem.value = 'El navegador no dejó copiar. Vuelve a intentar.'
  }
}

async function send(t: CommentThread) {
  sending.value = true
  problem.value = ''
  try {
    const res = await $fetch<{ repliesToday: number }>('/api/comments/reply', {
      method: 'POST',
      body: { commentId: t.commentId, videoId: t.videoId, text: text.value, drafted: drafted.value },
    })
    sent.value = { ...sent.value, [t.commentId]: text.value.trim() }
    repliesToday.value = props.isDemo ? repliesToday.value + 1 : res.repliesToday
    open.value = null
  } catch (err) {
    problem.value = messageOf(err)
  } finally {
    sending.value = false
  }
}

const ago = (iso: string) => {
  const h = (Date.now() - new Date(iso).getTime()) / 3600_000
  if (h < 1) return 'hace un momento'
  if (h < 24) return `hace ${Math.floor(h)} h`
  const d = Math.floor(h / 24)
  return d === 1 ? 'hace 1 día' : `hace ${d} días`
}
const initial = (name: string) => name.replace(/^@/, '').charAt(0).toUpperCase() || '?'
</script>

<template>
  <div class="cm">
    <p v-if="error" class="banner banner-error" role="alert">{{ messageOf(error) }}</p>

    <div v-else-if="pending && !data" class="kw-loading" aria-busy="true">
      <span v-for="i in 5" :key="i" class="kw-skel cm-skel" />
    </div>

    <template v-else-if="data">
      <div class="cm-bar">
        <div class="segmented cm-filters" role="group" aria-label="Qué comentarios ver">
          <button v-for="f in FILTERS" :key="f.key" type="button" :aria-pressed="filter === f.key" @click="filter = f.key">
            {{ f.label }} <span class="cm-count">{{ counts[f.key] }}</span>
          </button>
        </div>
        <div class="cm-meta">
          <span :class="{ 'cm-limit': atLimit }">{{ repliesToday }} de {{ data.access.limit }} respuestas en 24 h</span>
          <button class="link-button" type="button" :disabled="pending" @click="refresh()">{{ pending ? 'Cargando…' : 'Cargar de nuevo' }}</button>
        </div>
      </div>

      <div v-if="!data.access.canReply" class="cm-permission panel">
        <div>
          <p class="cm-permission-title">Para responder desde aquí, Google tiene que darte permiso de comentar</p>
          <p class="cm-permission-sub">
            Hoy la app solo lee tu canal. Este permiso adicional deja publicar las respuestas que tú apruebes; nada se publica solo.
            Mientras tanto puedes leer y redactar.
          </p>
        </div>
        <a class="button button-primary" :href="permissionHref">Dar permiso para responder</a>
      </div>
      <p v-if="!data.access.ai" class="banner">
        Sin clave de IA por ahora: usa “Copiar para Claude”, pégalo en Claude con tu plan y trae la respuesta aquí para enviarla.
      </p>

      <div v-if="shown.length === 0" class="empty">
        <template v-if="filter === 'all'">
          <p class="empty-title">Tu canal no tiene comentarios recientes</p>
          <p>Aquí aparecen los 100 comentarios más nuevos de tus videos.</p>
        </template>
        <template v-else>
          <p class="empty-title">Nada pendiente aquí</p>
          <p>Respondiste todo lo de este filtro entre los 100 comentarios más recientes.</p>
        </template>
      </div>

      <ol v-else class="cm-list">
        <li v-for="t in shown" :key="t.id" class="cm-item" :class="{ 'is-open': open === t.commentId, 'is-sent': sent[t.commentId] }">
          <div class="cm-avatar" aria-hidden="true">
            <img v-if="t.authorAvatar" :src="t.authorAvatar" alt="" referrerpolicy="no-referrer" />
            <span v-else>{{ initial(t.authorName) }}</span>
          </div>
          <div class="cm-body">
            <p class="cm-head">
              <strong>{{ t.authorName }}</strong>
              <span>{{ ago(t.publishedAt) }}</span>
              <span v-if="t.likeCount > 0">{{ t.likeCount }} me gusta</span>
              <span v-if="isQuestion(t.text)" class="cm-tag">Pregunta</span>
            </p>
            <p class="cm-text">{{ t.text }}</p>

            <a
              v-if="data.videos[t.videoId] || t.videoId"
              class="cm-video"
              :href="`https://www.youtube.com/watch?v=${t.videoId}&lc=${t.commentId}`"
              target="_blank"
              rel="noopener"
            >
              <span v-if="data.videos[t.videoId]?.score != null" class="cm-video-score" :class="`is-${badgeTier(data.videos[t.videoId]!.score)}`">
                {{ formatScore(data.videos[t.videoId]!.score!) }}
              </span>
              <span class="cm-video-title">{{ data.videos[t.videoId]?.title ?? 'Ver en YouTube' }}</span>
            </a>

            <ul v-if="t.replies.length > 0" class="cm-replies">
              <li v-for="r in t.replies" :key="r.id" :class="{ 'is-mine': r.authorChannelId === data.channelId }">
                <strong>{{ r.authorChannelId === data.channelId ? 'Tú' : r.authorName }}</strong> {{ r.text }}
              </li>
            </ul>

            <p v-if="sent[t.commentId]" class="cm-sent">
              <span class="cm-sent-mark" aria-hidden="true">✓</span>
              Respondiste: {{ sent[t.commentId] }}
            </p>

            <template v-else-if="open === t.commentId">
              <div class="cm-composer">
                <label class="sr-only" :for="`reply-${t.commentId}`">Tu respuesta</label>
                <textarea
                  :id="`reply-${t.commentId}`"
                  v-model="text"
                  rows="3"
                  :maxlength="MAX_REPLY_CHARS"
                  :placeholder="drafting ? 'Redactando un borrador…' : 'Escribe tu respuesta'"
                  :disabled="drafting"
                  @input="drafted = drafted && text.length > 0"
                />
                <p v-if="noReply" class="form-note">La IA sugiere no responder este comentario (parece spam u ofensivo). Puedes escribir igual si quieres.</p>
                <p v-if="problem" class="form-error" role="alert">{{ problem }}</p>
                <p v-if="copiedFor === t.commentId" class="cm-copied">
                  Copiado. Pégalo en Claude, copia lo que te responda y pégalo en el cuadro de arriba.
                  <a href="https://claude.ai/new" target="_blank" rel="noopener">Abrir Claude</a>
                </p>
                <div class="cm-hint">
                  <label class="sr-only" :for="`hint-${t.commentId}`">Indicación para la IA</label>
                  <input
                    :id="`hint-${t.commentId}`"
                    v-model="hint"
                    type="text"
                    maxlength="300"
                    placeholder="Indicación para la IA (opcional): más corto, invítalo al Discord…"
                    @keydown.enter.prevent="data.access.ai ? draft(t) : copyForClaude(t)"
                  />
                  <button v-if="data.access.ai" class="button" type="button" :disabled="drafting" @click="draft(t)">
                    {{ drafting ? 'Redactando…' : text ? 'Otro borrador' : 'Redactar con IA' }}
                  </button>
                  <button class="button" :class="{ 'link-button': data.access.ai }" type="button" @click="copyForClaude(t)">
                    {{ copiedFor === t.commentId ? 'Copiar de nuevo' : 'Copiar para Claude' }}
                  </button>
                </div>
                <div class="cm-actions">
                  <span class="cm-chars">{{ text.length }} / {{ MAX_REPLY_CHARS }}</span>
                  <button class="link-button" type="button" @click="open = null">Cancelar</button>
                  <button
                    class="button button-primary"
                    type="button"
                    :disabled="!text.trim() || sending || drafting || !data.access.canReply || atLimit"
                    :title="!data.access.canReply ? 'Primero da permiso para responder' : atLimit ? 'Llegaste al tope de hoy' : 'Publicar en YouTube con tu nombre'"
                    @click="send(t)"
                  >
                    {{ sending ? 'Enviando…' : 'Enviar respuesta' }}
                  </button>
                </div>
              </div>
            </template>

            <div v-else-if="t.canReply" class="cm-start">
              <button v-if="data.access.ai" class="button" type="button" @click="start(t, true)">Redactar con IA</button>
              <button v-else class="button" type="button" @click="copyForClaude(t)">Copiar para Claude</button>
              <button class="link-button" type="button" @click="start(t, false)">Escribir respuesta</button>
            </div>
          </div>
        </li>
      </ol>

      <p class="form-note cm-note">
        Se leen los 100 comentarios más recientes ({{ data.access.quota.list }} unidad de cuota por carga). Cada respuesta enviada
        gasta {{ data.access.quota.reply }} unidades de la cuota compartida de YouTube, por eso hay un tope de {{ data.access.limit }} al día.
        La IA solo propone: nada se publica hasta que pulsas “Enviar respuesta”.
      </p>
    </template>
  </div>
</template>
