const MESSAGES: Record<string, string> = {
  access_denied: "Sign-in was cancelled.",
  state_mismatch: "That sign-in attempt could not be verified. Start it again from this page.",
  identity_in_use: "That account is already connected to a different user.",
  provider_already_linked: "This user already has a different account for that provider.",
  oauth_failed: "Sign-in failed. Try again.",
};

export function authErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return MESSAGES[code] ?? "Sign-in failed. Try again.";
}
