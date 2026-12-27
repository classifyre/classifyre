import { ValidationPipe, type ArgumentMetadata } from '@nestjs/common';
import { ProductSemanticsController } from './product-semantics.controller';

/** What reaches a method, or why nothing does: as Nest runs the pipe. */
async function arrives(
  method: keyof ProductSemanticsController,
  at: number,
  type: ArgumentMetadata['type'],
  value: unknown,
): Promise<any> {
  const [pipe] = Reflect.getMetadata(
    '__pipes__',
    ProductSemanticsController,
  ) as ValidationPipe[];
  const types = Reflect.getMetadata(
    'design:paramtypes',
    ProductSemanticsController.prototype,
    method,
  ) as ArgumentMetadata['metatype'][];
  try {
    return await pipe.transform(value, { type, metatype: types[at] });
  } catch (error) {
    return (error as { getResponse(): { message: string[] } }).getResponse()
      .message;
  }
}

describe('ProductSemanticsController', () => {
  it('takes the version of the address as a number', async () => {
    expect(
      await arrives('discardDraft', 1, 'query', { draftVersion: '28' }),
    ).toEqual({ draftVersion: 28 });
    expect(await arrives('discardDraft', 1, 'query', {})).toEqual(
      expect.arrayContaining([expect.stringContaining('draftVersion')]),
    );
  });

  it.each([
    [{}, 'metrics'],
    [{ metrics: 'orders.revenue' }, 'metrics must be an array'],
    [{ metrics: Array(21).fill('a') }, 'no more than 20'],
    [{ metrics: ['a'], groupBy: [{ grain: 'month' }] }, 'groupBy.0.column'],
    [
      { metrics: ['a'], groupBy: [{ column: 'b', grain: 'century' }] },
      'groupBy.0.grain',
    ],
    [{ metrics: ['a'], limit: 'ten' }, 'limit'],
  ])('refuses the question %j', async (question, says) => {
    expect(String(await arrives('query', 1, 'body', question))).toContain(says);
  });

  it('refuses a proposal that cannot be read, and says where', () => {
    const applyProposal = jest.fn();
    const controller = new ProductSemanticsController(
      { applyProposal } as never,
      {} as never,
      {} as never,
    );
    expect(() =>
      controller.applyProposal('dp', {
        draftVersion: 1,
        proposal: { metrics: [{ name: 'Net Revenue' }] },
      }),
    ).toThrow(/^metrics\.0\.name/);
    expect(applyProposal).not.toHaveBeenCalled();
  });
});
