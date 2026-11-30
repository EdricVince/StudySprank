<template>
  <div class="p-6 lg:p-8">
    <TeacherPageHeader :title="$t('teacher.flashcards.title')" :subtitle="$t('teacher.flashcards.subtitle')" :icon="Layers">
      <template #actions>
        <button
          class="border-border text-foreground hover:bg-secondary flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors"
          data-test="import-csv"
          @click="csvInput?.click()"
        >
          <Upload class="h-4 w-4" />
          {{ $t('teacher.flashcards.importCsv') }}
        </button>
        <input ref="csvInput" type="file" accept=".csv,text/csv" class="hidden" data-test="csv-input" @change="onCsvPick" />
        <button
          class="bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium shadow-sm transition-colors"
          data-test="new-deck"
          @click="openDeck(null)"
        >
          <Plus class="h-4 w-4" />
          {{ $t('teacher.flashcards.newDeck') }}
        </button>
      </template>
    </TeacherPageHeader>

    <TeacherStatRow :stats="stats" />

    <!-- How sharing works -->
    <div class="bg-primary/5 border-primary/20 text-foreground mb-6 rounded-2xl border p-4 text-sm leading-relaxed" data-test="sharing-note">
      <p>🌐 {{ $t('teacher.flashcards.publicNote') }}</p>
      <p class="text-muted-foreground mt-1">
        🔒 {{ $t('teacher.flashcards.classNote') }}
        <router-link to="/teacher/classes" class="text-primary font-medium hover:underline">{{ $t('teacher.flashcards.goClasses') }}</router-link>
      </p>
    </div>

    <div v-if="loading" class="flex items-center justify-center py-20">
      <Loader2 class="text-primary h-8 w-8 animate-spin" />
    </div>
    <div v-else-if="loadError" class="bg-destructive/10 text-destructive rounded-2xl p-6 text-center text-sm" role="alert">
      {{ loadError }}
      <button class="ml-2 underline" @click="load">{{ $t('teacher.vocabulary.retry') }}</button>
    </div>

    <div v-else-if="!myDecks.length" class="bg-card border-border flex flex-col items-center gap-3 rounded-2xl border py-16 text-center" data-test="empty">
      <div class="bg-primary/10 flex h-16 w-16 items-center justify-center rounded-2xl text-3xl">🗂️</div>
      <h3 class="text-foreground text-lg font-semibold">{{ $t('teacher.flashcards.emptyTitle') }}</h3>
      <p class="text-muted-foreground max-w-md text-sm">{{ $t('teacher.flashcards.emptyDesc') }}</p>
    </div>

    <ul v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-test="deck-list">
      <li
        v-for="deck in myDecks"
        :key="deck.id"
        class="bg-card border-border flex flex-col gap-3 rounded-2xl border p-5 transition-shadow hover:shadow-md"
        :data-test="`deck-${deck.id}`"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h3 class="text-foreground truncate font-semibold">{{ deck.title }}</h3>
            <p class="text-muted-foreground mt-0.5 line-clamp-2 text-xs">{{ deck.description || deck.category }}</p>
          </div>
          <span
            class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold"
            :class="deck.is_public ? 'bg-chart-2/15 text-chart-2' : 'bg-secondary text-muted-foreground'"
            data-test="deck-visibility"
          >{{ deck.is_public ? $t('teacher.flashcards.public') : $t('teacher.flashcards.private') }}</span>
        </div>
        <p class="text-muted-foreground text-sm">{{ $t('teacher.flashcards.cardsMeta', { n: deck.cards.length, category: deck.category }) }}</p>
        <div class="mt-auto flex flex-wrap items-center gap-2">
          <button class="text-foreground hover:bg-secondary flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm" data-test="edit" @click="openDeck(deck.id)">
            <Pencil class="h-3.5 w-3.5" /> {{ $t('common.edit') }}
          </button>
          <button class="text-foreground hover:bg-secondary flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm" data-test="export" @click="exportDeck(deck)">
            <Download class="h-3.5 w-3.5" /> {{ $t('teacher.flashcards.exportCsv') }}
          </button>
          <button class="text-foreground hover:bg-secondary flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm" data-test="toggle" @click="toggleVisibility(deck)">
            <component :is="deck.is_public ? Lock : Globe" class="h-3.5 w-3.5" />
            {{ deck.is_public ? $t('teacher.flashcards.makePrivate') : $t('teacher.flashcards.makePublic') }}
          </button>
          <button class="text-destructive hover:bg-destructive/10 ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm" data-test="delete" @click="remove(deck)">
            <Trash2 class="h-3.5 w-3.5" />
          </button>
        </div>
      </li>
    </ul>

    <TeacherDeckModal :show="showModal" :deck="editing" :seed="seed" @close="showModal = false" @saved="load" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import TeacherPageHeader from '@/components/teacher/TeacherPageHeader.vue'
import TeacherStatRow from '@/components/teacher/TeacherStatRow.vue'
import TeacherDeckModal from '@/components/flashcard/TeacherDeckModal.vue'
import { Layers, Globe, Lock, CreditCard, Plus, Upload, Download, Pencil, Trash2, Loader2Icon as Loader2 } from '@/components/icons'
import { api } from '@/utils/api'
import { errorText } from '@/utils/skills'
import { MAX_CSV_CARDS, downloadCardsCsv, readCardsCsv } from '@/utils/csv'
import { useAuthStore } from '@/stores/auth.store'
import { useToast } from '@/composables/useToast'
import type { DeckCardData, FlashcardDeckData } from '@/types/content'

const { t } = useI18n()
const toast = useToast()
const authStore = useAuthStore()

const decks = ref<FlashcardDeckData[]>([])
const loading = ref(true)
const loadError = ref('')

const showModal = ref(false)
const editing = ref<FlashcardDeckData | null>(null)
const seed = ref<{ title: string; cards: DeckCardData[] } | null>(null)
const csvInput = ref<HTMLInputElement | null>(null)

/** The teacher's own decks that are not tied to a class: public (every student) or private. Class decks live in their class. */
const myDecks = computed(() => decks.value.filter((d) => d.owner_id === authStore.user?.id && d.class_id == null))

const stats = computed(() => [
  { label: t('teacher.flashcards.stats.decks'), value: myDecks.value.length, icon: Layers, color: 'text-primary', bg: 'bg-primary/10' },
  { label: t('teacher.flashcards.stats.public'), value: myDecks.value.filter((d) => d.is_public).length, icon: Globe, color: 'text-chart-2', bg: 'bg-chart-2/10' },
  { label: t('teacher.flashcards.stats.cards'), value: myDecks.value.reduce((n, d) => n + d.cards.length, 0), icon: CreditCard, color: 'text-chart-3', bg: 'bg-chart-3/10' },
])

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    decks.value = await api.getFlashcardDecks()
  } catch (e) {
    loadError.value = errorText(e, t('teacher.flashcards.loadFailed'))
  } finally {
    loading.value = false
  }
}
onMounted(load)

function openDeck(id: number | null) {
  editing.value = id === null ? null : (decks.value.find((d) => d.id === id) ?? null)
  seed.value = null
  showModal.value = true
}

/** A CSV file starts a new deck: the teacher checks the cards, chooses who can see it and saves. */
async function onCsvPick(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const read = await readCardsCsv(file)
  if ('error' in read) {
    const key = { type: 'onlyCsv', empty: 'noRows', tooMany: 'tooMany' }[read.error]
    toast.error(t(`flashcards.importModal.${key}`, { max: MAX_CSV_CARDS }))
    return
  }
  editing.value = null
  seed.value = { title: file.name.replace(/\.[^/.]+$/, ''), cards: read.cards }
  showModal.value = true
}

function exportDeck(deck: FlashcardDeckData) {
  downloadCardsCsv(deck.title, deck.cards)
}

async function toggleVisibility(deck: FlashcardDeckData) {
  try {
    const updated = await api.updateFlashcardDeck(deck.id, { is_public: !deck.is_public })
    const i = decks.value.findIndex((d) => d.id === deck.id)
    if (i >= 0) decks.value[i] = { ...decks.value[i]!, ...updated }
    toast.success(updated.is_public ? t('teacher.flashcards.nowPublic') : t('teacher.flashcards.nowPrivate'))
  } catch (e) {
    toast.error(errorText(e, t('classHub.deckModal.failed')))
  }
}

async function remove(deck: FlashcardDeckData) {
  if (!window.confirm(t('teacher.flashcards.confirmDelete', { name: deck.title }))) return
  try {
    await api.deleteFlashcardDeck(deck.id)
    decks.value = decks.value.filter((d) => d.id !== deck.id)
  } catch (e) {
    toast.error(errorText(e, t('classHub.deckModal.failed')))
  }
}
</script>
