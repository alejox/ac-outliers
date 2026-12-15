<script setup lang="ts">
import { AI_LIMIT_PER_DAY, type Fit, type TitleCheck } from '~~/shared/assistant'
import type { Keyword } from '~~/shared/keywords'
import type { ScoredVideo } from '~~/shared/outliers'

const props = defineProps<{
  /** Tus videos (del canal propio) para elegir cuál mejorar. */
  ownVideos: ScoredVideo[]
  hasMyChannel: boolean
}>()
defineEmits<{ go: [mode: 'following' | 'trends'] }>()

type Checked = { text: string; why?: string; check: TitleCheck }
type OptimizeRes = {
  mode: 'optimize'
  current: { text: string; check: TitleCheck } | null
  titles: Checked[]
  description: string
  tags: { tags: { text: string; word: Keyword | null }[]; chars: number; limit: number }
  thumbnailTexts: string[]
  notes: string
  context: { niche: number; words: number }
}
type IdeasRes = {
  mode: 'ideas'
  ideas: {
    title: string
    angle: string
    check: TitleCheck
    basedOn: { id: string; title: string; channel: string; score: number | null; thumbnailUrl: string | null; channelId: string }[]
  }[]
  context: { niche: number; words: number }
}

const tab = ref<'optimize' | 'ideas'>('optimize')
const source = ref<'mine' | 'new'>(props.ownVideos.length > 0 ? 'mine' : 'new')
const videoId = ref(props.ownVideos[0]?.id ?? '')
const title = ref('')
const about = ref('')

const loading = ref(false)
const problem = ref('')
const optimize = ref<OptimizeRes | null>(null)
const ideas = ref<IdeasRes | null>(null)

// Búsquedas con las que te encuentran (Mi canal): ayudan a la IA a elegir palabras.
const searchTerms = ref<string[]>([])
onMounted(async () => {
  if (!props.hasMyChannel) return
  try {
    const res = await $fetch<{ searchTerms?: { term: string }[] }>('/api/my-channel', { query: { days: 28 } })
    searchTerms.value = (res.searchTerms ?? []).map((t) => t.term)
  } catch {
    // Sin Mi canal: el asistente funciona igual.
  }
})

const messageOf = (err: any) => err?.data?.message ?? 'Algo falló. Vuelve a intentar.'

async function run(mode: 'optimize' | 'ideas') {
  loading.value = true
  problem.value = ''
  try {
    const body =
      mode === 'ideas'
        ? { mode, searchTerms: searchTerms.value }
        : source.value === 'mine'
          ? { mode, videoId: videoId.value, about: about.value, searchTerms: searchTerms.value }
          : { mode, title: title.value, about: about.value, searchTerms: searchTerms.value }
    const res = await $fetch<OptimizeRes | IdeasRes>('/api/assistant', { method: 'POST', body })
    if (res.mode === 'ideas') ideas.value = res
    else optimize.value = res
  } catch (err) {
    problem.value = messageOf(err)
  } finally {
    loading.value = false
  }
}

const canOptimize = computed(() => (source.value === 'mine' ? Boolean(videoId.value) : Boolean(title.value.trim() || about.value.trim())))

const FIT_LABEL: Record<Fit, string> = { alto: 'Encaje alto', medio: 'Encaje medio', bajo: 'Sin frases de outliers' }
const fitTitle = (c: TitleCheck) =>
  c.matches.length > 0
    ? `Usa ${c.matches.map((k) => `«${k.text}» (${k.outliers} outliers, ${formatScore(k.avgScore)})`).join(', ')}`
    : 'No usa ninguna de las frases que se repiten en los outliers de tu nicho'

const copied = ref<string | null>(null)
async function copy(key: string, text: string) {
  try {
    await navigator.clipboard.writeText(text)
    copied.value = key
    setTimeout(() => copied.value === key && (copied.value = null), 1500)
  } catch {
    problem.value = 'El navegador no dejó copiar.'
  }
}
</script>

<template>
  <div class="as">
    <div class="segmented as-tabs" role="tablist" aria-label="Qué quieres hacer">
      <button type="button" role="tab" :aria-selected="tab === 'optimize'" :aria-pressed="tab === 'optimize'" @click="tab = 'optimize'">Mejorar un video</button>
      <button type="button" role="tab" :aria-selected="tab === 'ideas'" :aria-pressed="tab === 'ideas'" @click="tab = 'ideas'">Ideas para tu próximo video</button>
    </div>

    <!-- Mejorar un video -->
    <section v-if="tab === 'optimize'" class="as-panel">
      <form class="as-form panel" @submit.prevent="run('optimize')">
        <div v-if="ownVideos.length > 0" class="segmented as-source" role="group" aria-label="Qué video">
          <button type="button" :aria-pressed="source === 'mine'" @click="source = 'mine'">Uno de mis videos</button>
          <button type="button" :aria-pressed="source === 'new'" @click="source = 'new'">Un video nuevo</button>
        </div>
        <label v-if="source === 'mine' && ownVideos.length > 0" class="as-field">
          <span>Video</span>
          <select v-model="videoId">
            <option v-for="v in ownVideos" :key="v.id" :value="v.id">
              {{ v.title }}{{ v.score !== null ? ` · ${formatScore(v.score)}` : '' }}
            </option>
          </select>
        </label>
        <label v-else class="as-field">
          <span>Título o idea (opcional)</span>
          <input v-model="title" type="text" maxlength="120" placeholder="Ej.: Mi Stream Deck casero" />
        </label>
        <label class="as-field">
          <span>De qué trata {{ source === 'mine' ? '(opcional)' : '' }}</span>
          <textarea v-model="about" rows="2" maxlength="600" placeholder="Ej.: armé un Stream Deck con un Arduino por 15 dólares y lo uso en mis directos" />
        </label>
        <div class="as-submit">
          <p class="form-note">
            {{ source === 'mine' ? 'Se leen su descripción y etiquetas actuales (1 unidad de cuota). ' : '' }}La IA propone y la app revisa cada título contra los outliers de tu nicho.
          </p>
          <button class="button button-primary" type="submit" :disabled="loading || !canOptimize">
            {{ loading ? 'Pensando…' : optimize ? 'Generar otras opciones' : 'Generar con IA' }}
          </button>
        </div>
      </form>

      <p v-if="problem" class="banner banner-error" role="alert">{{ problem }}</p>

      <div v-if="optimize" class="as-result">
        <p v-if="optimize.context.niche < 5" class="banner">
          Hay pocos outliers para comparar ({{ optimize.context.niche }}). Sigue más canales o un tema y las propuestas se apoyarán en más datos.
        </p>

        <section class="as-block">
          <h2 class="as-h">Títulos</h2>
          <p v-if="optimize.current" class="as-current">
            Actual: «{{ optimize.current.text }}» ·
            <span :class="`as-fit is-${optimize.current.check.fit}`" :title="fitTitle(optimize.current.check)">{{ FIT_LABEL[optimize.current.check.fit] }}</span>
          </p>
          <ol class="as-titles">
            <li v-for="(t, i) in optimize.titles" :key="i" class="as-title">
              <div class="as-title-main">
                <p class="as-title-text">{{ t.text }}</p>
                <p class="as-title-meta">
                  <span :class="`as-fit is-${t.check.fit}`" :title="fitTitle(t.check)">{{ FIT_LABEL[t.check.fit] }}</span>
                  <span :class="{ 'as-warn': t.check.long }">{{ t.check.length }} caracteres{{ t.check.long ? ' · se corta en el celular' : '' }}</span>
                  <span v-if="t.check.similarTo" class="as-warn" :title="t.check.similarTo">Parecido a uno tuyo</span>
                </p>
                <p v-if="t.check.matches.length" class="as-matches">
                  <span v-for="k in t.check.matches" :key="k.key">«{{ k.text }}» {{ k.outliers }} outliers · {{ formatScore(k.avgScore) }}</span>
                </p>
                <p v-if="t.why" class="as-why">{{ t.why }}</p>
              </div>
              <button class="link-button" type="button" @click="copy(`t${i}`, t.text)">{{ copied === `t${i}` ? 'Copiado' : 'Copiar' }}</button>
            </li>
          </ol>
        </section>

        <section v-if="optimize.description" class="as-block">
          <div class="as-block-head">
            <h2 class="as-h">Descripción</h2>
            <button class="link-button" type="button" @click="copy('desc', optimize.description)">{{ copied === 'desc' ? 'Copiada' : 'Copiar' }}</button>
          </div>
          <textarea v-model="optimize.description" class="as-desc" rows="7" aria-label="Descripción sugerida" />
        </section>

        <section v-if="optimize.tags.tags.length" class="as-block">
          <div class="as-block-head">
            <h2 class="as-h">Etiquetas</h2>
            <button class="link-button" type="button" @click="copy('tags', optimize.tags.tags.map((t) => t.text).join(', '))">
              {{ copied === 'tags' ? 'Copiadas' : `Copiar (${optimize.tags.chars} de ${optimize.tags.limit} caracteres)` }}
            </button>
          </div>
          <ul class="awords-list">
            <li
              v-for="t in optimize.tags.tags"
              :key="t.text"
              :class="{ 'is-own': t.word }"
              :title="t.word ? `La usan ${t.word.outliers} outliers de tu nicho, ${formatScore(t.word.avgScore)} en promedio` : ''"
            >
              <span class="awords-text">{{ t.text }}</span>
              <span v-if="t.word" class="awords-meta">{{ t.word.outliers }} outliers</span>
            </li>
          </ul>
        </section>

        <section v-if="optimize.thumbnailTexts.length" class="as-block">
          <h2 class="as-h">Texto para la miniatura</h2>
          <ul class="as-thumbs">
            <li v-for="(t, i) in optimize.thumbnailTexts" :key="i">{{ t }}</li>
          </ul>
        </section>

        <p v-if="optimize.notes" class="form-note as-notes">{{ optimize.notes }}</p>
      </div>
    </section>

    <!-- Ideas -->
    <section v-else class="as-panel">
      <div class="as-form panel as-ideas-intro">
        <p>Ideas que encajan con tu canal y con los outliers de los canales y temas que sigues. Cada una muestra en qué videos se apoya.</p>
        <button class="button button-primary" type="button" :disabled="loading" @click="run('ideas')">
          {{ loading ? 'Pensando…' : ideas ? 'Otras ideas' : 'Generar ideas' }}
        </button>
      </div>
      <p v-if="problem" class="banner banner-error" role="alert">{{ problem }}</p>

      <div v-if="ideas && ideas.context.niche === 0" class="empty">
        <p class="empty-title">Faltan outliers para inspirarse</p>
        <p>Sigue canales de tu tema o un tema completo y vuelve a intentarlo.</p>
        <p class="empty-actions">
          <button class="button" type="button" @click="$emit('go', 'following')">Seguir canales</button>
          <button class="link-button" type="button" @click="$emit('go', 'trends')">Seguir un tema</button>
        </p>
      </div>

      <ol v-else-if="ideas" class="as-ideas">
        <li v-for="(idea, i) in ideas.ideas" :key="i" class="as-idea panel">
          <div class="as-idea-head">
            <p class="as-title-text">{{ idea.title }}</p>
            <button class="link-button" type="button" @click="copy(`i${i}`, idea.title)">{{ copied === `i${i}` ? 'Copiado' : 'Copiar' }}</button>
          </div>
          <p class="as-title-meta">
            <span :class="`as-fit is-${idea.check.fit}`" :title="fitTitle(idea.check)">{{ FIT_LABEL[idea.check.fit] }}</span>
            <span :class="{ 'as-warn': idea.check.long }">{{ idea.check.length }} caracteres</span>
            <span v-if="idea.check.similarTo" class="as-warn" :title="idea.check.similarTo">Parecido a uno tuyo</span>
          </p>
          <p class="as-why">{{ idea.angle }}</p>
          <ul v-if="idea.basedOn.length" class="as-based" aria-label="Se apoya en">
            <li v-for="v in idea.basedOn" :key="v.id">
              <a :href="`https://www.youtube.com/watch?v=${v.id}`" target="_blank" rel="noopener" :title="v.title">
                <VideoThumb :src="v.thumbnailUrl" :title="v.title" :seed="v.channelId" :score="v.score" />
                <span class="as-based-title">{{ v.title }}</span>
                <span class="as-based-channel">{{ v.channel }}</span>
              </a>
            </li>
          </ul>
        </li>
      </ol>
    </section>

    <p class="form-note as-foot">
      La IA propone; el encaje con outliers, el largo y el parecido con tus títulos los calcula la app con tus datos. En prueba: {{ AI_LIMIT_PER_DAY }} pedidos a la IA al día.
    </p>
  </div>
</template>
