import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'

vi.mock('@/utils/api', () => ({
  api: { createFlashcardDeck: vi.fn(), updateFlashcardDeck: vi.fn(), generateVocabSet: vi.fn() },
}))
const downloads = vi.hoisted(() => ({ cards: vi.fn(), text: vi.fn() }))
vi.mock('@/utils/csv', async (orig) => ({
  ...(await orig<typeof import('@/utils/csv')>()),
  downloadCardsCsv: downloads.cards,
  downloadTextFile: downloads.text,
}))

import TeacherDeckModal from './TeacherDeckModal.vue'
import { api } from '@/utils/api'

const create = api.createFlashcardDeck as unknown as ReturnType<typeof vi.fn>
const update = api.updateFlashcardDeck as unknown as ReturnType<typeof vi.fn>

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
type Props = { classId?: number | null; deck?: unknown; seed?: unknown }
const mountModal = async (props: Props) => {
  const w = mount(TeacherDeckModal, {
    props: { ...props, show: false } as never,
    global: { plugins: [i18n], stubs: { Teleport: true, Transition: false } },
  })
  await w.setProps({ show: true }) // the form is filled each time the modal opens
  return w
}

const csvFile = (text: string) => {
  const f = new File([text], 'cards.csv', { type: 'text/csv' })
  if (typeof f.text !== 'function') Object.defineProperty(f, 'text', { value: () => Promise.resolve(text) })
  return f
}
const pickCsv = async (w: Awaited<ReturnType<typeof mountModal>>, text: string) => {
  const input = w.find('[data-test="deck-csv-input"]')
  Object.defineProperty(input.element, 'files', { value: [csvFile(text)], configurable: true })
  await input.trigger('change')
  await flushPromises()
}
const typeIn = async (w: Awaited<ReturnType<typeof mountModal>>, title: string) => {
  await w.find('#deck-title').setValue(title)
}

describe('TeacherDeckModal — a deck for a class (private) or for every student (public)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    create.mockResolvedValue({ id: 1 })
    update.mockResolvedValue({ id: 1 })
  })

  it('a class deck has no visibility choice: it says only the class sees it, and is saved with the class id', async () => {
    const w = await mountModal({ classId: 5 })
    expect(w.find('[data-test="deck-visibility"]').exists()).toBe(false)
    expect(w.find('[data-test="class-only-note"]').text()).toContain('only the students who joined')
    await typeIn(w, 'Unit 1')
    await w.find('#deck-cards').setValue('apple | quả táo')
    await w.findAll('button').find((b) => b.text() === 'Save')!.trigger('click')
    await flushPromises()
    const body = create.mock.calls[0]![0]
    expect(body).toMatchObject({ title: 'Unit 1', class_id: 5, cards: [{ term: 'apple', definition: 'quả táo' }] })
    expect(body).not.toHaveProperty('is_public')
  })

  it('without a class the teacher chooses public (all students, the default) or private', async () => {
    const w = await mountModal({ classId: null })
    expect(w.find('[data-test="class-only-note"]').exists()).toBe(false)
    expect((w.find('[data-test="visibility-public"]').element as HTMLInputElement).checked).toBe(true)
    await typeIn(w, 'Travel')
    await w.find('#deck-cards').setValue('ticket | vé')
    await w.findAll('button').find((b) => b.text() === 'Save')!.trigger('click')
    await flushPromises()
    expect(create.mock.calls[0]![0]).toMatchObject({ title: 'Travel', is_public: true })
    expect(create.mock.calls[0]![0]).not.toHaveProperty('class_id')

    create.mockClear()
    await w.setProps({ show: false })
    await w.setProps({ show: true })
    await typeIn(w, 'Draft')
    await w.find('#deck-cards').setValue('a | b')
    await w.find('[data-test="visibility-private"]').setValue(true)
    await w.findAll('button').find((b) => b.text() === 'Save')!.trigger('click')
    await flushPromises()
    expect(create.mock.calls[0]![0]).toMatchObject({ title: 'Draft', is_public: false })
  })

  it('editing a deck keeps its pictures and sounds (the text box only shows term | definition | example)', async () => {
    const deck = {
      id: 8, owner_id: 1, title: 'Animals', description: '', category: 'Vocabulary', is_public: true, class_id: null,
      cards: [
        { term: 'cat', definition: 'mèo', image: 'https://x.io/cat.png', audio: 'https://x.io/cat.mp3' },
        { term: 'dog', definition: 'chó' },
      ],
      created_at: '', updated_at: '',
    }
    const w = await mountModal({ classId: null, deck })
    await w.find('#deck-cards').setValue('cat | con mèo\ndog | chó\ncow | bò')
    await w.findAll('button').find((b) => b.text() === 'Save')!.trigger('click')
    await flushPromises()
    expect(update).toHaveBeenCalledWith(8, expect.objectContaining({
      is_public: true,
      cards: [
        { term: 'cat', definition: 'con mèo', image: 'https://x.io/cat.png', audio: 'https://x.io/cat.mp3' },
        { term: 'dog', definition: 'chó' },
        { term: 'cow', definition: 'bò' },
      ],
    }))
  })

  it('imports a CSV file into the cards box (keeping its pictures) and refuses a bad file', async () => {
    const w = await mountModal({ classId: null })
    await pickCsv(w, 'Term,Definition,Example,Image\nbee,ong,"A bee, buzzing.",https://x.io/bee.png\n')
    expect((w.find('#deck-cards').element as HTMLTextAreaElement).value).toBe('bee | ong | A bee, buzzing.')
    expect(w.text()).toContain('1 cards ready')
    await typeIn(w, 'Insects')
    await w.findAll('button').find((b) => b.text() === 'Save')!.trigger('click')
    await flushPromises()
    expect(create.mock.calls[0]![0].cards).toEqual([
      { term: 'bee', definition: 'ong', example: 'A bee, buzzing.', image: 'https://x.io/bee.png' },
    ])

    const w2 = await mountModal({ classId: null })
    await pickCsv(w2, 'Term,Definition\n')
    expect(w2.find('[role="alert"]').text()).toContain('No cards found')
  })

  it('exports the cards as CSV under the deck name, and offers a template', async () => {
    const w = await mountModal({ classId: null })
    expect((w.find('[data-test="deck-export"]').element as HTMLButtonElement).disabled).toBe(true) // nothing to export yet
    await typeIn(w, 'Fruit')
    await w.find('#deck-cards').setValue('apple | quả táo')
    await w.find('[data-test="deck-export"]').trigger('click')
    expect(downloads.cards).toHaveBeenCalledWith('Fruit', [{ term: 'apple', definition: 'quả táo' }])
    await w.find('[data-test="deck-template"]').trigger('click')
    expect(downloads.text).toHaveBeenCalledWith('flashcards-template.csv', expect.stringContaining('Term'))
  })

  it('starts a new deck from a CSV file picked on the page (title and cards are filled in)', async () => {
    const w = await mountModal({
      classId: null,
      seed: { title: 'verbs', cards: [{ term: 'go', definition: 'đi', image: 'https://x.io/go.png' }] },
    })
    expect((w.find('#deck-title').element as HTMLInputElement).value).toBe('verbs')
    expect((w.find('#deck-cards').element as HTMLTextAreaElement).value).toBe('go | đi')
    await w.findAll('button').find((b) => b.text() === 'Save')!.trigger('click')
    await flushPromises()
    expect(create.mock.calls[0]![0].cards).toEqual([{ term: 'go', definition: 'đi', image: 'https://x.io/go.png' }])
  })
})
