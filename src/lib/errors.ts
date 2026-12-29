export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly publicMessage: string;
  public readonly retryAfterSeconds?: number;

  constructor(
    statusCode: number,
    code: string,
    publicMessage: string,
    internalMessage?: string,
    retryAfterSeconds?: number,
  ) {
    super(internalMessage ?? publicMessage);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.publicMessage = publicMessage;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}

export function toPublicErrorPayload(err: unknown): {
  statusCode: number;
  body: { error: { code: string; message: string; retryAfterSeconds?: number } };
} {
  if (isAppError(err)) {
    return {
      statusCode: err.statusCode,
      body: {
        error: {
          code: err.code,
          message: err.publicMessage,
          ...(typeof err.retryAfterSeconds === "number"
            ? { retryAfterSeconds: err.retryAfterSeconds }
            : {}),
        },
      },
    };
  }
  return {
    statusCode: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred. Please try again later.",
      },
    },
  };
}
