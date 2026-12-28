import type { GoogleOAuthProvider, GoogleUserProfile } from "@/providers/google/interface";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";

/**
 * Real Google OAuth 2.0 Authorization Code + PKCE (S256) provider.
 */
export class GoogleOAuthClientProvider implements GoogleOAuthProvider {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;

  constructor(config: { clientId: string; clientSecret: string; redirectUri: string }) {
    this.clientId = config.clientId;
    this.clientSecret = config.clientSecret;
    this.redirectUri = config.redirectUri;
  }

  buildAuthorizationUrl(params: { state: string; codeChallenge: string }): string {
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", this.clientId);
    url.searchParams.set("redirect_uri", this.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", params.state);
    url.searchParams.set("code_challenge", params.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("prompt", "select_account");
    return url.toString();
  }

  async exchangeCode(params: { code: string; codeVerifier: string }): Promise<GoogleUserProfile> {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        code: params.code,
        code_verifier: params.codeVerifier,
        grant_type: "authorization_code",
        redirect_uri: this.redirectUri,
      }),
      cache: "no-store",
    });

    if (!tokenRes.ok) {
      throw new AppError(401, "GOOGLE_AUTH_FAILED", "Google sign-in could not be completed.");
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new AppError(401, "GOOGLE_AUTH_FAILED", "Google sign-in did not return an access token.");
    }

    const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      cache: "no-store",
    });

    if (!profileRes.ok) {
      throw new AppError(401, "GOOGLE_AUTH_FAILED", "Could not verify Google account profile.");
    }

    const profile = (await profileRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (!profile.sub || !profile.email) {
      throw new AppError(401, "GOOGLE_AUTH_FAILED", "Google profile is missing required email fields.");
    }

    return {
      sub: profile.sub,
      email: profile.email.trim().toLowerCase(),
      emailVerified: profile.email_verified === true,
      name: profile.name,
    };
  }
}

/**
 * Safe mock provider used ONLY in development/tests when Google OAuth keys are absent.
 * Redirects back to the local callback with a mock code so full redirect/state/PKCE flow can be tested.
 */
export class MockGoogleOAuthProvider implements GoogleOAuthProvider {
  private readonly redirectUri: string;
  private readonly profilesByCode = new Map<string, GoogleUserProfile>();

  constructor(redirectUri: string) {
    this.redirectUri = redirectUri;
  }

  registerMockProfile(code: string, profile: GoogleUserProfile): void {
    this.profilesByCode.set(code, profile);
  }

  buildAuthorizationUrl(params: { state: string; codeChallenge: string }): string {
    const url = new URL(this.redirectUri);
    url.searchParams.set("code", "mock_unregistered");
    url.searchParams.set("state", params.state);
    return url.toString();
  }

  async exchangeCode(params: { code: string }): Promise<GoogleUserProfile> {
    const registered = this.profilesByCode.get(params.code);
    if (registered) return registered;
    throw new AppError(
      401,
      "GOOGLE_MOCK_NOT_CONFIGURED",
      "Google OAuth keys are not configured in this environment. Please sign in with email and password.",
    );
  }
}

let cachedGoogleProvider: GoogleOAuthProvider | null = null;

export function getGoogleOAuthProvider(): GoogleOAuthProvider {
  if (cachedGoogleProvider) return cachedGoogleProvider;
  const env = getEnv();
  const redirectUri = env.GOOGLE_REDIRECT_URI ?? `${env.APP_URL}/api/auth/google/callback`;

  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    cachedGoogleProvider = new GoogleOAuthClientProvider({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri,
    });
    return cachedGoogleProvider;
  }

  if (!env.ALLOW_MOCK_PROVIDERS) {
    throw new Error("Google OAuth is not configured and mock providers are disabled.");
  }

  cachedGoogleProvider = new MockGoogleOAuthProvider(redirectUri);
  return cachedGoogleProvider;
}

export function setGoogleOAuthProviderForTest(provider: GoogleOAuthProvider | null): void {
  cachedGoogleProvider = provider;
}
