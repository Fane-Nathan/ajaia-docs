/** Something went wrong that the person can do something about. They see the message exactly as it's written here. */
export class UserFacingError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 409 | 413 = 400,
  ) {
    super(message);
    this.name = "UserFacingError";
  }
}
