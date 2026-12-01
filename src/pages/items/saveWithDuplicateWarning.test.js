import { saveWithDuplicateWarning } from './saveWithDuplicateWarning';

const duplicateError = (codes) => ({ response: { data: {
  code: 'DUPLICATE_ITEM_NAME', duplicates: codes.map((stcode) => ({ stcode })),
} } });
const source = { stcode: 'NEW', stname: 'มะนาว', unit: 'KG' };

test('unique name saves once without asking', async () => {
  const save = jest.fn().mockResolvedValue({});
  const confirm = jest.fn();
  expect(await saveWithDuplicateWarning(save, source, confirm)).toBe(true);
  expect(save).toHaveBeenCalledTimes(1);
  expect(confirm).not.toHaveBeenCalled();
});

test('cancel does not retry saving', async () => {
  const save = jest.fn().mockRejectedValue(duplicateError(['09108']));
  expect(await saveWithDuplicateWarning(save, source, jest.fn().mockResolvedValue(false))).toBe(false);
  expect(save).toHaveBeenCalledTimes(1);
});

test('confirmation retries the captured form and rewarns if another user added a duplicate', async () => {
  const save = jest.fn()
    .mockRejectedValueOnce(duplicateError(['09108']))
    .mockRejectedValueOnce(duplicateError(['09108', '2329']))
    .mockResolvedValue({});
  const confirm = jest.fn().mockResolvedValue(true);
  expect(await saveWithDuplicateWarning(save, source, confirm)).toBe(true);
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(save.mock.calls.map(([body]) => body.confirmed_duplicate_codes)).toEqual([[], ['09108'], ['09108', '2329']]);
  expect(save.mock.calls[2][0]).toEqual({ ...source, confirmed_duplicate_codes: ['09108', '2329'] });
  expect(source).not.toHaveProperty('confirmed_duplicate_codes');
});

test.each([new Error('Network failed'), { response: { data: { code: 'DUPLICATE_ITEM_CODE' } } }])(
  'network failures and duplicate codes do not bypass validation', async (error) => {
    const save = jest.fn().mockRejectedValue(error);
    const confirm = jest.fn();
    await expect(saveWithDuplicateWarning(save, source, confirm)).rejects.toBe(error);
    expect(save).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  }
);
