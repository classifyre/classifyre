import { connectedTo, linksBetween } from './incident-graph';
import { subjectKey, type SubjectRef } from './incident-rules';

const source: SubjectRef = { type: 'source', id: 's' };
const workflow: SubjectRef = { type: 'workflow', id: 'w' };
const product: SubjectRef = { type: 'data_product', id: 'p' };
const other: SubjectRef = { type: 'data_product', id: 'q' };
const upstream = new Map([
  [subjectKey(workflow), [source]],
  [subjectKey(product), [workflow]],
  [subjectKey(other), [product]],
]);
const drawn = (affected: SubjectRef[], up = upstream) =>
  linksBetween(affected, up).map((l) => `${l.from.id}>${l.to.id}`);

describe('how affected objects feed each other', () => {
  it('links neighbours, not everything behind them', () => {
    expect(drawn([source, workflow, product]).sort()).toEqual(['s>w', 'w>p']);
  });

  it('looks through what is not affected', () => {
    expect(drawn([source, product])).toEqual(['s>p']);
  });

  it('survives a circle', () => {
    const circle = new Map([
      [subjectKey(product), [other]],
      [subjectKey(other), [product]],
    ]);
    expect(drawn([product, other], circle).sort()).toEqual(['p>q', 'q>p']);
    expect(drawn([product, source], circle)).toEqual([]);
  });

  it('finds everything up and down from one, but not its siblings', () => {
    const sibling: SubjectRef = { type: 'workflow', id: 'v' };
    const links = linksBetween(
      [source, workflow, product, other, sibling],
      new Map([...upstream, [subjectKey(sibling), [source]]]),
    );
    expect([...connectedTo(product, links)].sort()).toEqual([
      'data_product:q',
      'source:s',
      'workflow:w',
    ]);
  });
});
