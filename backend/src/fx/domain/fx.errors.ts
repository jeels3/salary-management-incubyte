import type { FxErrorCode } from "./fx.types.js";

export class FxError extends Error {
  constructor(
    readonly code: FxErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "FxError";
  }
}
