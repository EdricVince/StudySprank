import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'

const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

vi.mock('@/utils/api', () => ({
  api: {
    getFlashcardDecks: vi.fn(),
    getVocabSets: vi.fn(),
    createFlashcardDeck: vi.fn(),
    updateFlashcardDeck: vi.fn(),
    deleteFlashcardDeck: vi.fn(),
  },
  ApiError: class ApiError extends Error { errorMessage = 'x' },
}))

vi.mock('@/stores/progress.store', () => ({
  useProgressStore: () => ({ streakCount: 2, totalCardsStudied: 5 }),
}))
// A student (role 1) with id 7
vi.mock('@/stores/auth.store', () => ({ useAuthStore: () => ({ user: { id: 7 }, isStudent: true }) }))

const downloads = vi.hoisted(() => ({ cards: vi.fn(), text: vi.fn() }))
vi.mock('@/utils/csv', async (orig) => ({
  ...(await orig<typeof import('@/utils/csv')>()),
  downloadCardsCsv: downloads.cards,
  downloadTextFile: downloads.text,
}))

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }))
vi.mock('@/composables/useToast', () => ({ useToast: () => toast }))

import FlashcardsPage from './FlashcardsPage.vue'
import { api } from '@/utils/api'

const getDecks = api.getFlashcardDecks as unknown as ReturnType<typeof vi.fn>
const getSets = api.getVocabSets as unknown as ReturnType<typeof vi.fn>
const createDeck = api.createFlashcardDeck as unknown as ReturnType<typeof vi.fn>

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
const mountPage = () =>
  mount(FlashcardsPage, { global: { plugins: [i18n], stubs: { Teleport: true, Transition: false } } })

const deck = (over: Record<string, unknown> = {}) => ({
  id: 1, owner_id: 7, owner_role: 1, owner_name: 'Me', title: 'My words', description: '', category: 'Vocabulary',
  cards: [{ term: 'apple', definition: 'quả táo' }], is_public: true, class_id: null, created_at: '', updated_at: '', ...over,
})

const csvFile = (text: string, name = 'fruit.csv') => {
  const f = new File([text], name, { type: 'text/csv' })
  if (typeof f.text !== 'function') Object.defineProperty(f, 'text', { value: () => Promise.resolve(text) })
  return f
}

describe('Student Flashcards — create, import and export decks, public or private', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getSets.mockResolvedValue([])
    getDecks.mockResolvedValue([])
  })

  it('lets a student create a deck and import a CSV file (these buttons used to be hidden from students)', async () => {
    const w = mountPage()
    await flushPromises()
    expect(w.find('[data-test="flashcard-create"]').exists()).toBe(true)
    expect(w.find('[data-test="flashcard-import"]').exists()).toBe(true)
  })

  it('groups decks: yours, your classes (private), teachers (public) and the student community', async () => {
    getDecks.mockResolvedValue([
      deck({ id: 1, title: 'Mine', is_public: false }),
      deck({ id: 2, owner_id: 20, owner_role: 2, title: 'Class unit 1', is_public: false, class_id: 5 }),
      deck({ id: 3, owner_id: 21, owner_role: 2, title: 'Teacher public' }),
      deck({ id: 4, owner_id: 30, owner_role: 1, title: 'Shared by Binh' }),
    ])
    const w = mountPage()
    await flushPromises()

    const headings = w.findAll('h2').map((h) => h.text())
    expect(headings.some((h) => h.includes('Your decks'))).toBe(true)
    expect(headings.some((h) => h.includes('From your classes'))).toBe(true)
    expect(headings.some((h) => h.includes('From teachers'))).toBe(true)
    expect(headings.some((h) => h.includes('Student community'))).toBe(true)

    const section = (title: string) => w.findAll('section').find((s) => s.find('h2').text().includes(title))!
    expect(section('From your classes').text()).toContain('Class unit 1')
    expect(section('From your classes').text()).toContain('Class only') // not "Public"
    expect(section('From teachers').text()).toContain('Teacher public')
    expect(section('From teachers').text()).not.toContain('Class unit 1')
    expect(section('Student community').text()).toContain('Shared by Binh')
    expect(section('Your decks').find('[data-test="deck-visibility"]').text()).toBe('Private')
  })

  it('exports a deck as CSV from its menu', async () => {
    getDecks.mockResolvedValue([deck({ id: 9, title: 'Fruit', cards: [{ term: 'apple', definition: 'quả táo' }] })])
    const w = mountPage()
    await flushPromises()
    await w.find('.deck-card button.hover\\:bg-secondary').trigger('click') // the "⋮" menu
    await w.find('[data-test="deck-export"]').trigger('click')
    expect(downloads.cards).toHaveBeenCalledWith('Fruit', [{ term: 'apple', definition: 'quả táo' }])
  })

  it('imports a CSV file as a public deck by default, or a private one when the box is unticked', async () => {
    createDeck.mockResolvedValue({ id: 50 })
    const w = mountPage()
    await flushPromises()
    await w.find('[data-test="flashcard-import"]').trigger('click')

    const input = w.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [csvFile('Term,Definition\napple,quả táo\nbook,sách\n')], configurable: true })
    await input.trigger('change')
    await flushPromises()

    const box = w.find('[data-test="import-public"]')
    expect((box.element as HTMLInputElement).checked).toBe(true)
    expect(w.text()).toContain('Every student and teacher can find and study this deck.')
    await box.setValue(false)
    expect(w.text()).toContain('Only you can see this deck.')

    const importBtn = w.findAll('button').filter((b) => b.text() === 'Import').pop()!
    await importBtn.trigger('click')
    await flushPromises()

    expect(createDeck).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'fruit', is_public: false, cards: [expect.objectContaining({ term: 'apple' }), expect.objectContaining({ term: 'book' })] }),
    )
    expect(push).toHaveBeenCalledWith('/flashcards/50')
  })

  it('refuses a file that is not CSV, empty, or too big, and says why', async () => {
    const w = mountPage()
    await flushPromises()
    await w.find('[data-test="flashcard-import"]').trigger('click')
    const input = w.find('input[type="file"]')

    Object.defineProperty(input.element, 'files', { value: [csvFile('Term,Definition\n')], configurable: true })
    await input.trigger('change')
    await flushPromises()
    await w.findAll('button').filter((b) => b.text() === 'Import').pop()!.trigger('click')
    await flushPromises()

    expect(createDeck).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('No cards found'))
  })

  it('offers a CSV template to download', async () => {
    const w = mountPage()
    await flushPromises()
    await w.find('[data-test="flashcard-import"]').trigger('click')
    const input = w.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [csvFile('Term,Definition\na,b\n')], configurable: true })
    await input.trigger('change')
    await flushPromises()
    await w.find('[data-test="import-template"]').trigger('click')
    expect(downloads.text).toHaveBeenCalledWith('flashcards-template.csv', expect.stringContaining('Term'))
  })
})
