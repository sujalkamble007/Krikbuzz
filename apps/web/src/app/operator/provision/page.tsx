"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthApiError, provisionAdminRequest } from "../../../lib/auth-client";

interface FormState {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  provisionSecret: string;
}

const INITIAL_FORM: FormState = {
  name: "",
  email: "",
  password: "",
  confirmPassword: "",
  provisionSecret: "",
};

export default function OperatorProvisionPage() {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setError(null);
    setSuccess(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const name = form.name.trim();
    const email = form.email.trim();
    if (!name || !email || !form.password || !form.provisionSecret) {
      setError("Complete every field before submitting.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address.");
      return;
    }
    if (form.password.length < 8) {
      setError("The admin password must be at least 8 characters.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const user = await provisionAdminRequest({
        name,
        email,
        password: form.password,
        provisionSecret: form.provisionSecret,
      });
      setForm(INITIAL_FORM);
      setSuccess(`Admin account created for ${user.email}. Sign in at /login.`);
    } catch (cause) {
      setError(
        cause instanceof AuthApiError
          ? cause.status === 403
            ? "Provisioning is disabled or the secret is incorrect."
            : cause.status === 409
              ? "That email is already registered. Choose another email."
              : cause.message
          : "Unable to provision the admin account. Try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main
      id="main-content"
      className="page-fade-in mx-auto flex min-h-[calc(100svh-64px)] w-full max-w-lg flex-col justify-center px-3 py-5 sm:px-6 sm:py-8"
    >
      <div className="rounded-xl border border-amber-300/50 bg-[var(--bg-surface)] p-4 shadow-sm sm:p-8 dark:border-amber-400/30">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">
          Private operator tool
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Provision an admin
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          Use only from a trusted device. The provisioning secret is sent over
          HTTPS for this request and is never stored in the browser.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-3 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
          >
            {error}
          </div>
        )}
        {success && (
          <div
            role="status"
            className="mt-5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200"
          >
            {success}{" "}
            <Link
              href="/login"
              className="font-semibold underline underline-offset-2 hover:opacity-80"
            >
              Sign in
            </Link>
          </div>
        )}

        <form onSubmit={submit} noValidate className="mt-6 space-y-4">
          <Field
            label="Name"
            id="operator-name"
            value={form.name}
            onChange={(value) => update("name", value)}
            disabled={submitting}
          />
          <Field
            label="Admin email"
            id="operator-email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={(value) => update("email", value)}
            disabled={submitting}
          />
          <Field
            label="Admin password"
            id="operator-password"
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={(value) => update("password", value)}
            disabled={submitting}
          />
          <Field
            label="Confirm password"
            id="operator-confirm-password"
            type="password"
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={(value) => update("confirmPassword", value)}
            disabled={submitting}
          />
          <Field
            label="Provisioning secret"
            id="operator-provision-secret"
            type="password"
            autoComplete="off"
            value={form.provisionSecret}
            onChange={(value) => update("provisionSecret", value)}
            disabled={submitting}
          />
          <button
            type="submit"
            disabled={submitting}
            className="min-h-11 w-full rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Creating admin…" : "Create admin account"}
          </button>
        </form>
      </div>
    </main>
  );
}

function Field({
  label,
  id,
  value,
  onChange,
  disabled,
  type = "text",
  autoComplete = "off",
}: {
  label: string;
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  type?: string;
  autoComplete?: string;
}) {
  return (
    <label
      htmlFor={id}
      className="block text-sm font-medium text-[var(--text-primary)]"
    >
      {label}
      <input
        id={id}
        name={id}
        type={type}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-base text-[var(--text-primary)] focus:border-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-60 dark:focus:border-teal-400 dark:focus-visible:outline-teal-400 sm:text-sm"
      />
    </label>
  );
}
