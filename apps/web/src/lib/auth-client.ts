export type UserRole = "fan" | "admin";

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface SignupInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AdminProvisionInput {
  name: string;
  email: string;
  password: string;
  provisionSecret: string;
}

export class AuthApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
  }
}

export const AUTH_TOKEN_STORAGE_KEY = "krikbuzz_auth_token";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isUserRole(value: unknown): value is UserRole {
  return value === "fan" || value === "admin";
}

export function isPublicUser(value: unknown): value is PublicUser {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.name === "string" &&
    typeof value.email === "string" &&
    isUserRole(value.role)
  );
}

function isAuthResponse(value: unknown): value is AuthResponse {
  if (!isRecord(value)) return false;
  return (
    typeof value.token === "string" &&
    value.token.length > 0 &&
    isPublicUser(value.user)
  );
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const token = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return token && token.length > 0 ? token : null;
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota or private browsing restrictions.
  }
}

export function clearStoredToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

function decodeBase64Url(segment: string): string | null {
  try {
    const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
    const paddingLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(paddingLength);
    return atob(padded);
  } catch {
    return null;
  }
}

/**
 * Decodes the JWT `exp` claim client-side strictly for UX expiry cleanup.
 * Never trust client-side decoding for authorization; the server verifies all tokens.
 */
export function getTokenExpiryMs(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;

  const decoded = decodeBase64Url(parts[1]);
  if (!decoded) return null;

  try {
    const payload: unknown = JSON.parse(decoded);
    if (!isRecord(payload) || typeof payload.exp !== "number") return null;
    if (!Number.isFinite(payload.exp) || payload.exp <= 0) return null;
    return payload.exp * 1000;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string): boolean {
  const expiryMs = getTokenExpiryMs(token);
  if (expiryMs === null) return true;
  return Date.now() >= expiryMs;
}

function extractServerMessage(body: unknown): string | null {
  if (!isRecord(body)) return null;
  if (typeof body.message === "string" && body.message.trim().length > 0) {
    return body.message.trim();
  }
  return null;
}

function defaultMessageForStatus(
  status: number,
  context: "login" | "signup" | "me",
): string {
  if (status === 400) {
    return "Please check your details and try again.";
  }
  if (status === 401) {
    return context === "login"
      ? "Invalid email or password."
      : "Your session has expired. Please log in again.";
  }
  if (status === 409) {
    return "An account with this email already exists.";
  }
  if (status === 429) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (status >= 500) {
    return "The server is temporarily unavailable. Please try again shortly.";
  }
  return "Request failed. Please try again.";
}

async function parseErrorResponse(
  response: Response,
  context: "login" | "signup" | "me",
): Promise<AuthApiError> {
  let serverMessage: string | null = null;
  try {
    const body: unknown = await response.json();
    serverMessage = extractServerMessage(body);
  } catch {
    serverMessage = null;
  }

  // Keep user-facing error copy safe and specific for key auth status codes.
  const message =
    response.status === 401 ||
    response.status === 409 ||
    response.status === 429 ||
    response.status >= 500
      ? defaultMessageForStatus(response.status, context)
      : (serverMessage ?? defaultMessageForStatus(response.status, context));

  return new AuthApiError(response.status, message);
}

async function sendAuthJsonRequest(
  path: string,
  payload: LoginInput | SignupInput,
  context: "login" | "signup",
): Promise<AuthResponse> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
  } catch {
    throw new AuthApiError(
      0,
      "Network error. Check your connection and try again.",
    );
  }

  if (!response.ok) {
    throw await parseErrorResponse(response, context);
  }

  const body: unknown = await response.json();
  if (!isAuthResponse(body)) {
    throw new AuthApiError(
      500,
      "Received an unexpected response from the server.",
    );
  }

  return body;
}

export function signupRequest(input: SignupInput): Promise<AuthResponse> {
  return sendAuthJsonRequest(
    "/api/auth/signup",
    {
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      password: input.password,
    },
    "signup",
  );
}

export function loginRequest(input: LoginInput): Promise<AuthResponse> {
  return sendAuthJsonRequest(
    "/api/auth/login",
    {
      email: input.email.trim().toLowerCase(),
      password: input.password,
    },
    "login",
  );
}

export async function provisionAdminRequest(
  input: AdminProvisionInput,
): Promise<PublicUser> {
  let response: Response;
  try {
    response = await fetch("/api/auth/admin/provision", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-provision-secret": input.provisionSecret,
      },
      body: JSON.stringify({
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        password: input.password,
      }),
      cache: "no-store",
    });
  } catch {
    throw new AuthApiError(
      0,
      "Network error. Check your connection and try again.",
    );
  }

  if (!response.ok) {
    throw await parseErrorResponse(response, "signup");
  }

  const body: unknown = await response.json();
  if (isRecord(body) && isPublicUser(body.user) && body.user.role === "admin") {
    return body.user;
  }

  throw new AuthApiError(
    500,
    "Received an unexpected response from the server.",
  );
}

export async function fetchMeRequest(token: string): Promise<PublicUser> {
  let response: Response;
  try {
    response = await fetch("/api/auth/me", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
  } catch {
    throw new AuthApiError(
      0,
      "Network error. Check your connection and try again.",
    );
  }

  if (!response.ok) {
    throw await parseErrorResponse(response, "me");
  }

  const body: unknown = await response.json();
  if (isRecord(body) && isPublicUser(body.user)) {
    return body.user;
  }

  throw new AuthApiError(
    500,
    "Received an unexpected response from the server.",
  );
}
