import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateFlashcardDeckDto,
  MAX_DECK_CARDS,
  UpdateFlashcardDeckDto,
} from './flashcard-decks.service';

const check = async <T extends object>(
  cls: new () => T,
  plain: Record<string, unknown>,
) => {
  const errors = await validate(plainToInstance(cls, plain), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.length === 0;
};

const card = (over: Record<string, unknown> = {}) => ({
  term: 'apple',
  definition: 'quả táo',
  ...over,
});

describe('Flashcard deck input (what a student or teacher may save, e.g. from a CSV file)', () => {
  it('accepts a normal deck with cards, examples and media links', async () => {
    expect(
      await check(CreateFlashcardDeckDto, {
        title: 'Fruit',
        description: 'Everyday fruit',
        category: 'Vocabulary',
        is_public: true,
        cards: [
          card({ example: 'I eat an apple.' }),
          card({ image: 'https://example.com/apple.png' }),
          card({ image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }),
          card({ audio: 'https://example.com/apple.mp3' }),
          card({ definition: '' }), // a CSV row may leave the definition blank
        ],
      }),
    ).toBe(true);
  });

  it('requires a title and a term on every card', async () => {
    expect(await check(CreateFlashcardDeckDto, { title: '' })).toBe(false);
    expect(
      await check(CreateFlashcardDeckDto, {
        title: 'x',
        cards: [card({ term: '' })],
      }),
    ).toBe(false);
  });

  it('refuses links that are not http(s) or a matching data URL (javascript:, file:, wrong media type)', async () => {
    for (const bad of [
      { image: 'javascript:alert(1)' },
      { image: 'file:///etc/passwd' },
      { image: 'cat.png' },
      { image: 'data:text/html;base64,PGgxPg==' },
      { audio: 'data:image/png;base64,AAAA' },
      { audio: 'ftp://example.com/a.mp3' },
    ]) {
      expect(
        await check(CreateFlashcardDeckDto, {
          title: 'x',
          cards: [card(bad)],
        }),
      ).toBe(false);
    }
  });

  it('limits the size of a deck and of each field', async () => {
    const many = Array.from({ length: MAX_DECK_CARDS + 1 }, () => card());
    expect(
      await check(CreateFlashcardDeckDto, { title: 'x', cards: many }),
    ).toBe(false);
    expect(
      await check(CreateFlashcardDeckDto, {
        title: 'x',
        cards: many.slice(0, MAX_DECK_CARDS),
      }),
    ).toBe(true);
    expect(
      await check(UpdateFlashcardDeckDto, {
        cards: [card({ term: 'x'.repeat(301) })],
      }),
    ).toBe(false);
    expect(
      await check(UpdateFlashcardDeckDto, {
        cards: [card({ definition: 'x'.repeat(2001) })],
      }),
    ).toBe(false);
    expect(
      await check(CreateFlashcardDeckDto, {
        title: 'x'.repeat(256),
      }),
    ).toBe(false);
  });

  it('does not accept extra fields on a card or on the deck', async () => {
    expect(
      await check(CreateFlashcardDeckDto, {
        title: 'x',
        cards: [card({ id: 1, isFavorite: true })],
      }),
    ).toBe(false);
    expect(
      await check(CreateFlashcardDeckDto, { title: 'x', owner_id: 5 }),
    ).toBe(false);
  });

  it('lets an update change only what it sends, and take a deck out of a class with null', async () => {
    expect(await check(UpdateFlashcardDeckDto, { is_public: false })).toBe(
      true,
    );
    expect(await check(UpdateFlashcardDeckDto, { class_id: null })).toBe(true);
    expect(await check(UpdateFlashcardDeckDto, { class_id: 0 })).toBe(false);
  });
});
