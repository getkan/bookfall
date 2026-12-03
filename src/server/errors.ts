export type ErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation_failed"
  | "precondition_required"
  | "stale_reading"
  | "invalid_parameters"
  | "invalid_timestamp"
  | "invalid_cursor"
  | "revision_expired"
  | "rate_limited"
  | "internal_error";

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
