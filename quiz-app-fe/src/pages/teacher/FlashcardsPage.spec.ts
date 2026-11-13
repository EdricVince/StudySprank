import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'

vi.mock('@/utils/api', () => ({
  api: { getFlashcardDecks: vi.fn(), updateFlashcardDeck: vi.fn(), deleteFlashcardDeck: vi.fn() },
}))
vi.mock('@/stores/auth.store', () => ({ useAuthStore: () => ({ user: { id: 3 } }) }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }))
vi.mock('@/composables/useToast', () => ({ useToast: () => toast }))
const downloads = vi.hoisted(() => ({ cards: vi.fn() }))
vi.mock('@/utils/csv', async (orig) => ({ ...(await orig<typeof import('@/utils/csv')>()), downloadCardsCsv: downloads.cards }))

import TeacherFlashcardsPage from './FlashcardsPage.vue'
import { api } from '@/utils/api'

const getDecks = api.getFlashcardDecks as unknown as ReturnType<typeof vi.fn>
const updateDeck = api.updateFlashcardDeck as unknown as ReturnType<typeof vi.fn>
const deleteDeck = api.deleteFlashcardDeck as unknown as ReturnType<typeof vi.fn>

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
const mountPage = () =>
  mount(TeacherFlashcardsPage, {
    global: {
      plugins: [i18n],
      stubs: { Teleport: true, Transition: false, 'router-link': { template: '<a><slot /></a>' }, TeacherDeckModal: { props: ['show', 'deck', 'seed'], template: '<div data-test="modal" :data-open="show" :data-deck="deck?.id" :data-seed="seed?.title" />' } },
    },
  })

const deck = (over: Record<string, unknown> = {}) => ({
  id: 1, owner_id: 3, owner_role: 2, title: 'Travel', description: 'Airport words', category: 'Vocabulary',
  cards: [{ term: 'ticket', definition: 'vé' }, { term: 'gate', definition: 'cổng' }], is_public: true, class_id: null, created_at: '', updated_at: '', ...over,
})

describe('Teacher Flashcards — public decks for every student', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getDecks.mockResolvedValue([])
  })

  it('shows an empty state that explains public decks and the CSV file', async () => {
    const w = mountPage()
    await flushPromises()
    expect(w.find('[data-test="empty"]').text()).toContain('Public decks are available to all students')
    expect(w.find('[data-test="sharing-note"]').text()).toContain('appears in every student')
    expect(w.find('[data-test="sharing-note"]').text()).toContain('only one class')
  })

  it('lists only the teacher\'s own decks that are not for a class (class decks stay private to their class)', async () => {
    getDecks.mockResolvedValue([
      deck({ id: 1, title: 'Public deck' }),
      deck({ id: 2, title: 'Private deck', is_public: false }),
      deck({ id: 3, title: 'Class deck', is_public: false, class_id: 9 }),
      deck({ id: 4, title: 'Someone else', owner_id: 99 }),
    ])
    const w = mountPage()
    await flushPromises()
    const text = w.find('[data-test="deck-list"]').text()
    expect(text).toContain('Public deck')
    expect(text).toContain('Private deck')
    expect(text).not.toContain('Class deck')
    expect(text).not.toContain('Someone else')
    expect(w.find('[data-test="deck-1"] [data-test="deck-visibility"]').text()).toBe('Public')
    expect(w.find('[data-test="deck-2"] [data-test="deck-visibility"]').text()).toBe('Private')
    expect(w.text()).toContain('2 cards · Vocabulary')
  })

  it('exports a deck as CSV', async () => {
    getDecks.mockResolvedValue([deck()])
    const w = mountPage()
    await flushPromises()
    await w.find('[data-test="deck-1"] [data-test="export"]').trigger('click')
    expect(downloads.cards).toHaveBeenCalledWith('Travel', [{ term: 'ticket', definition: 'vé' }, { term: 'gate', definition: 'cổng' }])
  })

  it('makes a deck public or private with one click', async () => {
    getDecks.mockResolvedValue([deck({ is_public: false })])
    updateDeck.mockResolvedValue(deck({ is_public: true }))
    const w = mountPage()
    await flushPromises()
    await w.find('[data-test="deck-1"] [data-test="toggle"]').trigger('click')
    await flushPromises()
    expect(updateDeck).toHaveBeenCalledWith(1, { is_public: true })
    expect(w.find('[data-test="deck-1"] [data-test="deck-visibility"]').text()).toBe('Public')
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('all students can study it'))
  })

  it('deletes a deck only after confirming', async () => {
    getDecks.mockResolvedValue([deck()])
    deleteDeck.mockResolvedValue(undefined)
    const confirm = vi.spyOn(window, 'confirm')
    const w = mountPage()
    await flushPromises()

    confirm.mockReturnValueOnce(false)
    await w.find('[data-test="deck-1"] [data-test="delete"]').trigger('click')
    expect(deleteDeck).not.toHaveBeenCalled()

    confirm.mockReturnValueOnce(true)
    await w.find('[data-test="deck-1"] [data-test="delete"]').trigger('click')
    await flushPromises()
    expect(deleteDeck).toHaveBeenCalledWith(1)
    expect(w.find('[data-test="empty"]').exists()).toBe(true)
  })

  it('opens the editor for a new deck, an existing deck, or a CSV file', async () => {
    getDecks.mockResolvedValue([deck()])
    const w = mountPage()
    await flushPromises()
    expect(w.find('[data-test="modal"]').attributes('data-open')).toBe('false')

    await w.find('[data-test="new-deck"]').trigger('click')
    expect(w.find('[data-test="modal"]').attributes('data-open')).toBe('true')
    expect(w.find('[data-test="modal"]').attributes('data-deck')).toBeUndefined()

    await w.find('[data-test="deck-1"] [data-test="edit"]').trigger('click')
    expect(w.find('[data-test="modal"]').attributes('data-deck')).toBe('1')

    const input = w.find('[data-test="csv-input"]')
    const f = new File(['Term,Definition\ngo,đi\n'], 'verbs.csv', { type: 'text/csv' })
    if (typeof f.text !== 'function') Object.defineProperty(f, 'text', { value: () => Promise.resolve('Term,Definition\ngo,đi\n') })
    Object.defineProperty(input.element, 'files', { value: [f], configurable: true })
    await input.trigger('change')
    await flushPromises()
    expect(w.find('[data-test="modal"]').attributes('data-seed')).toBe('verbs')
    expect(w.find('[data-test="modal"]').attributes('data-deck')).toBeUndefined()
  })

  it('refuses a CSV file with no usable rows', async () => {
    const w = mountPage()
    await flushPromises()
    const input = w.find('[data-test="csv-input"]')
    const f = new File(['Term,Definition\n'], 'empty.csv', { type: 'text/csv' })
    if (typeof f.text !== 'function') Object.defineProperty(f, 'text', { value: () => Promise.resolve('Term,Definition\n') })
    Object.defineProperty(input.element, 'files', { value: [f], configurable: true })
    await input.trigger('change')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('No cards found'))
    expect(w.find('[data-test="modal"]').attributes('data-open')).toBe('false')
  })

  it('shows an error with a retry when the decks cannot be loaded', async () => {
    getDecks.mockRejectedValueOnce(new Error('down'))
    const w = mountPage()
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(true)
    getDecks.mockResolvedValue([deck()])
    await w.find('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="deck-list"]').exists()).toBe(true)
  })
})
