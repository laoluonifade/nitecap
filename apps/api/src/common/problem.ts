/** A client-facing error: rendered as `{error, reference}` with the given status. */
export class Problem extends Error {
  reference: string | null = null;

  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'Problem';
  }
}
