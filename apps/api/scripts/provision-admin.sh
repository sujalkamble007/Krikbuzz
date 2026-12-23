#!/usr/bin/env bash
set +x
set -euo pipefail

# Run from a trusted terminal. Credentials are read interactively and passed
# through stdin, so they do not appear in command arguments or shell history.
origin="${1:-http://127.0.0.1:3001}"
case "$origin" in
  http://127.0.0.1:3001|http://localhost:3001|https://krikbuzz-live-api-sujal.fly.dev) ;;
  *) echo "Unsupported API origin. Use the local API or the deployed Fly API." >&2; exit 1 ;;
esac

if [[ ! -t 0 ]]; then
  echo "Run this command in an interactive terminal." >&2
  exit 1
fi

echo "Create a new admin account on $origin"
IFS= read -r -p "Name: " admin_name
IFS= read -r -p "New admin email: " admin_email
IFS= read -r -s -p "Password (8–128 characters): " admin_password
echo
IFS= read -r -s -p "Confirm password: " confirmation
echo
if [[ "$admin_password" != "$confirmation" ]]; then
  echo "Passwords do not match." >&2
  exit 1
fi
unset confirmation
IFS= read -r -s -p "Admin provisioning secret: " provision_secret
echo

printf '%s\0' "$admin_name" "$admin_email" "$admin_password" "$provision_secret" |
  node --input-type=module -e '
    import { readFileSync } from "node:fs";
    const [name, email, password, secret] = readFileSync(0, "utf8").split("\0");
    try {
      const response = await fetch(`${process.argv[1]}/api/auth/admin/provision`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-provision-secret": secret },
        body: JSON.stringify({ name, email, password }),
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        const reason = response.status === 409 ? "Email already registered; choose a new email."
          : response.status === 403 ? "Provisioning is disabled or the secret is incorrect."
          : `Provisioning failed (HTTP ${response.status}).`;
        console.error(reason);
        process.exitCode = 1;
      } else {
        const result = await response.json();
        if (result.user?.role !== "admin") throw new Error("Unexpected response");
        console.log("Admin account created. Sign in using the shared login page.");
      }
    } catch {
      console.error("Unable to confirm provisioning. Check the API before retrying.");
      process.exitCode = 1;
    }
  ' "$origin"
