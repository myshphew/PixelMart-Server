type Details = {
  /** Lets the client react to one specific case. */
  code?: string;
  /** One message per form field, shown beside that field. */
  fields?: Record<string, string>;
};

/** An error whose message is safe to show to the client. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: Details = {},
  ) {
    super(message);
  }
}
