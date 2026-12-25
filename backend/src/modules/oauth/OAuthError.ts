/** An error in the shape RFC 6749 / 7591 clients expect: `{ error, error_description }`. */
export class OAuthError extends Error {
  constructor(
    readonly code: 'invalid_request' | 'invalid_grant' | 'invalid_target' | 'invalid_redirect_uri' | 'unsupported_grant_type' | 'temporarily_unavailable',
    description: string,
  ) {
    super(description);
  }
}
