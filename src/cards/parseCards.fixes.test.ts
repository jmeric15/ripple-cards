import { expect, it } from 'vitest';
import { parseCards } from './parseCards';

// Anki puts tags last, after every field (review r1: tags were lost past the third column).
it('reads an Anki tags column that comes after three fields', () => {
  const [card] = parseCards(
    '#separator:tab\n#tags column:4\nhola\thello\tex\tgreet\n',
    'a.txt',
  ).cards;
  expect(card).toMatchObject({ front: 'hola', back: 'hello', notes: 'ex', tags: ['greet'] });
});

// A tab .txt reads like a .tsv (review r1: it took the plain-text path and lost the notes column).
it('reads a three-column tab .txt as a table', () => {
  const [card] = parseCards('hola\thello\tnote1\n', 'a.txt').cards;
  expect(card).toMatchObject({ front: 'hola', back: 'hello', notes: 'note1' });
});
