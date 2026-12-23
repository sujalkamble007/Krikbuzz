"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../components/auth-provider";
import { AuthApiError, signupRequest } from "../../lib/auth-client";

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

function validateSignup(
  name: string,
  email: string,
  password: string,
): FieldErrors {
  const errors: FieldErrors = {};
  const trimmedName = name.trim();
  const trimmedEmail = email.trim();

  if (!trimmedName) {
    errors.name = "Name is required.";
  } else if (trimmedName.length > 80) {
    errors.name = "Name must be 80 characters or fewer.";
  }

  if (!trimmedEmail) {
    errors.email = "Email is required.";
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = "Enter a valid email address.";
  }

  if (!password) {
    errors.password = "Password is required.";
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }

  return errors;
}

export default function SignupPage() {
  const router = useRouter();
  const { user, loading, login } = useAuth();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace("/");
    }
  }, [loading, user, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    setFormError(null);
    const errors = validateSignup(name, email, password);
    setFieldErrors(errors);

    if (errors.name || errors.email || errors.password) {
      return;
    }

    setIsSubmitting(true);
    try {
      const auth = await signupRequest({ name, email, password });
      login(auth);
      router.replace("/");
    } catch (error) {
      if (error instanceof AuthApiError) {
        if (error.status === 409) {
          setFormError(
            "An account with this email already exists. Try logging in instead.",
          );
        } else if (error.status === 429) {
          setFormError(
            "Too many attempts. Please wait a moment and try again.",
          );
        } else {
          setFormError(error.message);
        }
      } else {
        setFormError(
          "Unable to create your account right now. Please try again.",
        );
      }
      setIsSubmitting(false);
    }
  };

  return (
    <main
      id="main-content"
      className="page-fade-in mx-auto flex min-h-[calc(100svh-64px)] w-full max-w-md flex-col justify-center px-3 py-5 sm:px-6 sm:py-6"
    >
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Create a fan account
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Join the chat and earn points for your predictions.
        </p>

        {formError && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-3 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
          >
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="signup-name"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Name
            </label>
            <input
              id="signup-name"
              name="name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (fieldErrors.name) {
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={
                fieldErrors.name ? "signup-name-error" : undefined
              }
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] aria-invalid:border-rose-500 px-3.5 py-2.5 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-60 dark:focus:border-teal-400 dark:focus-visible:outline-teal-400 sm:text-sm"
              placeholder="Your name"
            />
            {fieldErrors.name && (
              <p
                id="signup-name-error"
                role="alert"
                className="mt-1.5 text-sm text-rose-600 dark:text-rose-300"
              >
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="signup-email"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Email
            </label>
            <input
              id="signup-email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={
                fieldErrors.email ? "signup-email-error" : undefined
              }
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] aria-invalid:border-rose-500 px-3.5 py-2.5 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-60 dark:focus:border-teal-400 dark:focus-visible:outline-teal-400 sm:text-sm"
              placeholder="you@example.com"
            />
            {fieldErrors.email && (
              <p
                id="signup-email-error"
                role="alert"
                className="mt-1.5 text-sm text-rose-600 dark:text-rose-300"
              >
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="signup-password"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Password
            </label>
            <input
              id="signup-password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password
                  ? "signup-password-help signup-password-error"
                  : "signup-password-help"
              }
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] aria-invalid:border-rose-500 px-3.5 py-2.5 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-60 dark:focus:border-teal-400 dark:focus-visible:outline-teal-400 sm:text-sm"
              placeholder="Create a password"
            />
            <p
              id="signup-password-help"
              className="mt-1.5 text-xs text-[var(--text-muted)]"
            >
              Use at least 8 characters.
            </p>
            {fieldErrors.password && (
              <p
                id="signup-password-error"
                role="alert"
                className="mt-1 text-sm text-rose-600 dark:text-rose-300"
              >
                {fieldErrors.password}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[var(--action)] px-4 py-2.5 text-sm font-semibold text-white transition hover:enabled:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:outline-teal-400"
          >
            {isSubmitting ? "Creating account…" : "Sign up"}
          </button>
        </form>

        <p className="mt-4 border-t border-[var(--border-subtle)] pt-2 text-center text-sm text-[var(--text-secondary)]">
          Already have an account?{" "}
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center font-semibold text-teal-700 underline-offset-4 hover:text-teal-800 hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:text-teal-300 dark:hover:text-teal-200 dark:focus-visible:outline-teal-400"
          >
            Log in
          </Link>
        </p>
      </div>
    </main>
  );
}
