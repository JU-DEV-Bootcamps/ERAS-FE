import { getHttpErrorMessage } from './http-error-message';

describe('getHttpErrorMessage', () => {
  const fallback = 'Something went wrong';

  it('[722-return-errors-as-problem-details/AC-9] returns the detail of a Problem Details error', () => {
    // GIVEN the API answers with a Problem Details body
    const error = {
      error: {
        type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
        title: 'Bad Request',
        status: 400,
        detail: 'Evaluation with Name Main already exists',
        traceId: '00-abc-01',
      },
    };

    // WHEN the message is read / THEN it is the detail, not the generic title
    expect(getHttpErrorMessage(error, fallback)).toBe(
      'Evaluation with Name Main already exists'
    );
  });

  it('[722-return-errors-as-problem-details/AC-10] returns the fallback when the error has no detail', () => {
    // GIVEN a Problem Details body without detail (for example a 401) / WHEN the message is read
    const error = { error: { title: 'Unauthorized', status: 401 } };

    // THEN the screen's default message is used
    expect(getHttpErrorMessage(error, fallback)).toBe(fallback);
  });

  it('should fall back when the detail is empty or not text', () => {
    expect(getHttpErrorMessage({ error: { detail: '   ' } }, fallback)).toBe(
      fallback
    );
    expect(getHttpErrorMessage({ error: { detail: 42 } }, fallback)).toBe(
      fallback
    );
  });

  it('should fall back when there is no Problem Details body', () => {
    expect(getHttpErrorMessage({ error: 'plain text' }, fallback)).toBe(
      fallback
    );
    expect(getHttpErrorMessage({ error: {} }, fallback)).toBe(fallback);
    expect(getHttpErrorMessage({ error: null }, fallback)).toBe(fallback);
    expect(getHttpErrorMessage(new Error('boom'), fallback)).toBe(fallback);
    expect(getHttpErrorMessage(null, fallback)).toBe(fallback);
    expect(getHttpErrorMessage(undefined, fallback)).toBe(fallback);
  });
});
