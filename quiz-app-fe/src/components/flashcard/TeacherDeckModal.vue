<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="show" class="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div class="absolute inset-0 bg-black/60 backdrop-blur-sm" @click="emit('close')"></div>
        <div class="bg-card border-border relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border shadow-xl">
          <div class="border-border flex items-center justify-between border-b px-6 py-4">
            <h3 class="text-foreground text-lg font-semibold">
              {{ deck ? $t('classHub.deckModal.editTitle') : $t('classHub.deckModal.newTitle') }}
            </h3>
            <button type="button" class="text-muted-foreground hover:text-foreground" :aria-label="$t('common.close')" @click="emit('close')">✕</button>
          </div>

          <div class="space-y-4 overflow-y-auto px-6 py-5">
            <div class="space-y-1.5">
              <label class="text-foreground text-sm font-medium" for="deck-title">{{ $t('classHub.deckModal.name') }}</label>
              <input id="deck-title" v-model.trim="form.title" type="text" maxlength="120" :class="fieldClass"
                :placeholder="$t('classHub.deckModal.namePlaceholder')" />
            </div>

            <div class="grid gap-4 sm:grid-cols-2">
              <div class="space-y-1.5">
                <label class="text-foreground text-sm font-medium" for="deck-cat">{{ $t('classHub.deckModal.category') }}</label>
                <select id="deck-cat" v-model="form.category" :class="fieldClass">
                  <option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option>
                </select>
              </div>
              <div class="space-y-1.5">
                <label class="text-foreground text-sm font-medium" for="deck-desc">{{ $t('classHub.deckModal.description') }}</label>
                <input id="deck-desc" v-model.trim="form.description" type="text" maxlength="200" :class="fieldClass" />
              </div>
            </div>

            <!-- Who can study it. A class deck is always private to its class; any other deck can be shared with every student. -->
            <fieldset v-if="!forClass" class="space-y-2" data-test="deck-visibility">
              <legend class="text-foreground text-sm font-medium">{{ $t('classHub.deckModal.visibility') }}</legend>
              <label
                v-for="opt in VISIBILITY"
                :key="opt"
                class="flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors"
                :class="form.visibility === opt ? 'border-primary bg-primary/5' : 'border-border hover:bg-secondary/50'"
              >
                <input v-model="form.visibility" type="radio" name="deck-visibility" :value="opt" class="accent-primary mt-0.5 h-4 w-4" :data-test="`visibility-${opt}`" />
                <span class="text-foreground text-sm font-medium">
                  {{ $t(`classHub.deckModal.${opt}`) }}
                  <span class="text-muted-foreground block text-xs font-normal">{{ $t(`classHub.deckModal.${opt}Hint`) }}</span>
                </span>
              </label>
            </fieldset>
            <p v-else class="bg-secondary/60 text-muted-foreground rounded-xl px-3 py-2 text-xs" data-test="class-only-note">
              🔒 {{ $t('classHub.deckModal.classOnlyNote') }}
            </p>

            <!-- AI helper: fills the cards box from a topic -->
            <div class="border-primary/30 bg-primary/5 space-y-3 rounded-xl border p-4">
              <p class="text-foreground text-sm font-semibold">✨ {{ $t('classHub.deckModal.aiTitle') }}</p>
              <div class="grid gap-3 sm:grid-cols-3">
                <input
                  v-model.trim="ai.topic" type="text" maxlength="120" :class="[fieldClass, 'sm:col-span-3']"
                  :placeholder="$t('classHub.deckModal.aiTopicPlaceholder')" :aria-label="$t('classHub.deckModal.aiTopic')"
                />
                <select v-model="ai.level" :class="[fieldClass, 'sm:col-span-2']" :aria-label="$t('classHub.deckModal.aiLevel')">
                  <option v-for="l in LEVELS" :key="l" :value="l">{{ l }}</option>
                </select>
                <input v-model.number="ai.count" type="number" min="5" max="30" :class="fieldClass" :aria-label="$t('classHub.deckModal.aiCount')" />
              </div>
              <button
                type="button"
                class="bg-primary text-primary-foreground hover:bg-primary/90 rounded-xl px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50"
                :disabled="generating || !ai.topic"
                @click="generate"
              >
                {{ generating ? $t('classHub.deckModal.aiGenerating') : $t('classHub.deckModal.aiGenerate') }}
              </button>
              <p v-if="aiError" class="text-destructive text-xs" role="alert">{{ aiError }}</p>
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-3">
                <label class="text-foreground text-sm font-medium" for="deck-cards">{{ $t('classHub.deckModal.cards') }}</label>
                <div class="flex items-center gap-3">
                  <button type="button" class="text-primary hover:text-primary/80 text-xs font-medium" data-test="deck-template" @click="downloadTextFile('flashcards-template.csv', cardsCsvTemplate())">
                    {{ $t('classHub.deckModal.csvTemplate') }}
                  </button>
                  <button type="button" class="text-primary hover:text-primary/80 text-xs font-medium disabled:opacity-40" :disabled="!parsed.length" data-test="deck-export" @click="exportCsv">
                    {{ $t('classHub.deckModal.exportCsv') }}
                  </button>
                  <button type="button" class="text-primary hover:text-primary/80 text-xs font-medium" data-test="deck-import" @click="csvInput?.click()">
                    {{ $t('classHub.deckModal.importCsv') }}
                  </button>
                </div>
                <input ref="csvInput" type="file" accept=".csv,text/csv" class="hidden" data-test="deck-csv-input" @change="onCsvPick" />
              </div>
              <p class="text-muted-foreground text-xs">{{ $t('classHub.deckModal.cardsHint') }}</p>
              <textarea
                id="deck-cards" v-model="form.cardText" rows="9" spellcheck="false"
                class="border-input bg-background focus:border-primary focus:ring-primary/20 w-full rounded-xl border p-3 font-mono text-sm outline-none focus:ring-2"
                :placeholder="'apple | quả táo\nbook | quyển sách'"
              />
              <p class="text-muted-foreground text-xs">{{ $t('classHub.deckModal.cardCount', { n: parsed.length }) }}</p>
            </div>

            <p v-if="error" class="text-destructive text-sm" role="alert">{{ error }}</p>
          </div>

          <div class="border-border flex justify-end gap-3 border-t px-6 py-4">
            <button type="button" class="bg-secondary text-secondary-foreground hover:bg-secondary/80 rounded-xl px-5 py-2.5 text-sm font-medium transition-colors" @click="emit('close')">
              {{ $t('common.cancel') }}
            </button>
            <button
              type="button"
              class="bg-primary text-primary-foreground hover:bg-primary/90 rounded-xl px-5 py-2.5 text-sm font-medium transition-colors disabled:opacity-50"
              :disabled="saving || !form.title || !parsed.length"
              @click="save"
            >
              {{ saving ? $t('classHub.deckModal.saving') : $t('common.save') }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { api } from '@/utils/api'
import { errorText } from '@/utils/skills'
import { cardsToLines, parseCardLines } from '@/utils/deckText'
import { MAX_CSV_CARDS, cardsCsvTemplate, downloadCardsCsv, downloadTextFile, readCardsCsv } from '@/utils/csv'
import type { DeckCardData, FlashcardDeckData } from '@/types/content'

// The deck form of a teacher: a deck for one of their classes (private to that class) or a public deck for every student.
const props = withDefaults(defineProps<{
  show: boolean
  /** The class the deck is for; null/undefined = not tied to a class (public or private to the teacher). */
  classId?: number | null
  /** The deck to edit; null/undefined creates a new one. */
  deck?: FlashcardDeckData | null
  /** A new deck that starts from the cards of a CSV file the teacher just picked. */
  seed?: { title: string; cards: DeckCardData[] } | null
}>(), { classId: null, deck: null, seed: null })
const emit = defineEmits<{ close: []; saved: [] }>()

const forClass = computed(() => props.classId != null)
const VISIBILITY = ['public', 'private'] as const

const { t, locale } = useI18n()
const LEVELS = ['Beginner (A1)', 'Elementary (A2)', 'Intermediate (B1)', 'Upper-Intermediate (B2)', 'Advanced (C1)']
const CATEGORIES = ['Vocabulary', 'Grammar', 'Idioms', 'Phrasal Verbs', 'Pronunciation', 'IELTS', 'General']
const fieldClass =
  'border-input bg-background focus:border-primary focus:ring-primary/20 h-11 w-full rounded-xl border px-3 text-sm outline-none focus:ring-2'

const form = reactive({
  title: '', category: 'Vocabulary', description: '', cardText: '',
  visibility: 'public' as (typeof VISIBILITY)[number],
})
const saving = ref(false)
const error = ref('')
const parsed = computed(() => parseCardLines(form.cardText))

// Fill the form each time the modal opens.
watch(
  () => props.show,
  (open) => {
    if (!open) return
    error.value = ''
    aiError.value = ''
    const d = props.deck
    const seed = d ? null : props.seed
    form.title = d?.title ?? seed?.title ?? ''
    form.category = d?.category ?? 'Vocabulary'
    form.description = d?.description ?? ''
    form.cardText = cardsToLines(d?.cards ?? seed?.cards ?? [])
    form.visibility = d && !d.is_public ? 'private' : 'public'
    media.clear()
    for (const c of d?.cards ?? seed?.cards ?? []) if (c.image || c.audio) media.set(c.term, { image: c.image, audio: c.audio })
  },
)

// AI helper: ask for a word list on a topic and drop it into the cards box for the teacher to edit.
const ai = reactive({ topic: '', level: 'Intermediate (B1)', count: 12 })
const generating = ref(false)
const aiError = ref('')

async function generate() {
  if (generating.value || !ai.topic) return
  generating.value = true
  aiError.value = ''
  try {
    const set = await api.generateVocabSet({
      topic: ai.topic,
      level: ai.level,
      language: 'en',
      meaningLanguage: locale.value as string,
      count: Math.min(30, Math.max(5, Number(ai.count) || 12)),
    })
    form.cardText = cardsToLines(set.words)
    if (!form.title) form.title = set.name
  } catch (e) {
    aiError.value = errorText(e, t('classHub.deckModal.aiFailed'))
  } finally {
    generating.value = false
  }
}

// A CSV file (Term, Definition, Example) is added to the cards box; it is stored when the deck is saved.
const csvInput = ref<HTMLInputElement | null>(null)
async function onCsvPick(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const read = await readCardsCsv(file)
  if ('error' in read) {
    const key = { type: 'onlyCsv', empty: 'noRows', tooMany: 'tooMany' }[read.error]
    error.value = t(`flashcards.importModal.${key}`, { max: MAX_CSV_CARDS })
    return
  }
  error.value = ''
  // Pictures and sounds from the file are kept: they are matched back to their word when the deck is saved.
  for (const c of read.cards) if (c.image || c.audio) media.set(c.term, { image: c.image, audio: c.audio })
  const lines = cardsToLines(read.cards.map((c) => (c.example ? { term: c.term, definition: c.definition, example: c.example } : { term: c.term, definition: c.definition })))
  form.cardText = form.cardText.trim() ? `${form.cardText.trim()}\n${lines}` : lines
}

/** Pictures / sounds by word: the ones the deck already had and the ones in an imported file. */
const media = new Map<string, { image?: string; audio?: string }>()

function cardsWithMedia() {
  return parsed.value.map((c) => ({ ...c, ...media.get(c.term) }))
}

function exportCsv() {
  downloadCardsCsv(form.title, cardsWithMedia())
}

async function save() {
  if (saving.value || !form.title || !parsed.value.length) return
  saving.value = true
  error.value = ''
  const body = {
    title: form.title,
    category: form.category,
    description: form.description,
    cards: cardsWithMedia(),
    // A class deck is private to its class (the server keeps it out of the public library); any other
    // deck is public for every student or private to the teacher. An older class deck stays in its class.
    ...(forClass.value
      ? { class_id: props.classId }
      : { is_public: form.visibility === 'public', ...(props.deck?.class_id != null ? { class_id: null } : {}) }),
  }
  try {
    if (props.deck) await api.updateFlashcardDeck(props.deck.id, body)
    else await api.createFlashcardDeck(body)
    emit('saved')
    emit('close')
  } catch (e) {
    error.value = errorText(e, t('classHub.deckModal.failed'))
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.modal-enter-active, .modal-leave-active { transition: all 0.25s ease; }
.modal-enter-from, .modal-leave-to { opacity: 0; }
</style>
