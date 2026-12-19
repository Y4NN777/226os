#!/usr/bin/env bash
# The one way to create, edit, decrypt and rotate the SOPS + age secrets files (ADR-0009).
#
#   secrets/<profile>.enc.env      variable names in clear, every value encrypted; COMMITTED
#   secrets/<profile>.recipients   PUBLIC age keys allowed to decrypt that profile; COMMITTED
#   .env.<profile>                 the decrypted file the Compose wrapper reads; git-ignored, mode 600
#   ~/.config/sops/age/keys.txt    each person's PRIVATE age key; never in Git, never printed here
#
# Commands:
#   keygen                  create your age key (refuses to overwrite one) and print the PUBLIC key
#   init <profile>          encrypt the env template (.env.example, comments stripped) for the profile's recipients; the database password, DATABASE_URL and CURSOR_KEY are generated and APP_ENV is set to the profile
#   edit <profile>          edit the encrypted file in $EDITOR (sops decrypts and re-encrypts)
#   decrypt <profile> [--force]   write .env.<profile> (mode 600); refuses to overwrite without --force
#   rotate <profile>        re-encrypt for the CURRENT recipients list and a fresh data key
#   check                   verify nothing under secrets/ is plaintext (scripts/check-secrets-encrypted.sh)
# Profiles: local-dev, staging-test, production-live. Needs sops and age (keygen only needs age-keygen).
#
# Exit: 0 ok, 1 any failure, 64 usage. Test/CI env overrides: SECRETS_DIR, SECRETS_OUT_DIR, SECRETS_ENV_TEMPLATE, SOPS_AGE_KEY_FILE.
set -euo pipefail
umask 077
# A KMS, PGP or Vault key group set in the caller's environment would silently change who can decrypt (or
# break encryption): only the age recipients of secrets/<profile>.recipients count.
unset SOPS_KMS_ARN SOPS_GCP_KMS_IDS SOPS_AZURE_KEYVAULT_URLS SOPS_PGP_FP SOPS_VAULT_URIS SOPS_HC_VAULT_TRANSIT_URI

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
secrets_dir="${SECRETS_DIR:-$root/secrets}"
out_dir="${SECRETS_OUT_DIR:-$root}"
template="${SECRETS_ENV_TEMPLATE:-$root/.env.example}"
# The default key file is exported only when it exists or when no SOPS_AGE_KEY is given (CI holds the key in the
# environment, and a path to a missing file must not be handed to sops next to it).
default_key_file="${XDG_CONFIG_HOME:-$HOME/.config}/sops/age/keys.txt"
if [ -n "${SOPS_AGE_KEY_FILE:-}" ]; then
  export SOPS_AGE_KEY_FILE
elif [ -f "$default_key_file" ] || [ -z "${SOPS_AGE_KEY:-}" ]; then
  export SOPS_AGE_KEY_FILE="$default_key_file"
fi

die() { printf 'secrets: %s\n' "$*" >&2; exit 1; }
usage() {
  sed -n '2,19p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2
  printf 'usage: %s keygen | init|edit|decrypt|rotate <profile> | check\n' "$0" >&2
  exit 64
}

need_sops() { command -v sops >/dev/null 2>&1 || die "sops is not installed (https://github.com/getsops/sops); install it, then retry"; }

profile_arg() {
  case "${1:-}" in
    local-dev | staging-test | production-live) printf '%s' "$1" ;;
    *) die "profile must be local-dev, staging-test or production-live (got '${1:-}')" ;;
  esac
}

# recipients PROFILE: the comma-separated public age keys of secrets/<profile>.recipients.
recipients() {
  local f="$secrets_dir/$1.recipients" line list="" lineno=0
  [ -f "$f" ] || die "$f is missing: each person runs 'scripts/secrets.sh keygen', then adds the PUBLIC key line to that file in a pull request"
  while IFS= read -r line || [ -n "$line" ]; do
    lineno=$((lineno + 1))
    case "$line" in '' | '#'*) continue ;; esac
    # The offending line is NOT printed: it may be a private key pasted by mistake.
    [[ "$line" =~ ^age1[a-z0-9]{58}$ ]] || die "$f:$lineno is not a public age key (age1...); a private key must never go in this file"
    list="${list:+$list,}$line"
  done <"$f"
  [ -n "$list" ] || die "$f lists no recipient: add at least one public age key"
  printf '%s' "$list"
}

# sops_decrypt SRC DEST: decrypt a dotenv file; on failure print what sops said (its first line; sops never
# prints secret values) instead of a guess.
sops_decrypt() {
  local errf
  errf="$(mktemp "${TMPDIR:-/tmp}/secrets-err.XXXXXX")"
  if ! sops decrypt --input-type dotenv --output-type dotenv "$1" >"$2" 2>"$errf"; then
    local said
    said="$(head -n 1 "$errf")"
    rm -f "$errf"
    rm -f "$2"
    die "could not decrypt $1 (sops said: ${said:-nothing}). Is your private key ($SOPS_AGE_KEY_FILE) one of its recipients?"
  fi
  rm -f "$errf"
}

# Plaintext is only ever held in a private directory (RAM-backed when available), removed on exit.
private_tmp() {
  local base="${TMPDIR:-/tmp}"
  [ -d /dev/shm ] && [ -w /dev/shm ] && base=/dev/shm
  mktemp -d "$base/secrets.XXXXXX"
}

cmd="${1:-}"
[ -n "$cmd" ] || usage
shift || true

case "$cmd" in
  keygen)
    # Cheap checks first (they need no tool); a tool check before them would hide the real answer.
    if [ -e "$SOPS_AGE_KEY_FILE" ] || [ -L "$SOPS_AGE_KEY_FILE" ]; then
      command -v age-keygen >/dev/null 2>&1 || die "$SOPS_AGE_KEY_FILE already exists: not overwriting it"
      pub="$(age-keygen -y "$SOPS_AGE_KEY_FILE" 2>/dev/null)" || die "$SOPS_AGE_KEY_FILE exists but is not a valid age key: not touching it"
      die "$SOPS_AGE_KEY_FILE already exists: not overwriting it. Your public key: $pub"
    fi
    command -v age-keygen >/dev/null 2>&1 || die "age-keygen is not installed (https://github.com/FiloSottile/age)"
    mkdir -p "$(dirname "$SOPS_AGE_KEY_FILE")" || die "cannot create the directory of $SOPS_AGE_KEY_FILE"
    err="$(age-keygen -o "$SOPS_AGE_KEY_FILE" 2>&1 >/dev/null)" || die "age-keygen failed: ${err:-no message}"
    chmod 600 "$SOPS_AGE_KEY_FILE"
    printf 'Created %s (private, mode 600: back it up somewhere safe, never commit it).\n' "$SOPS_AGE_KEY_FILE"
    printf 'Your PUBLIC key, to add to secrets/<profile>.recipients in a pull request:\n%s\n' "$(age-keygen -y "$SOPS_AGE_KEY_FILE")"
    ;;

  init)
    p="$(profile_arg "${1:-}")"
    target="$secrets_dir/$p.enc.env"
    [ ! -e "$target" ] || die "$target exists: use 'edit' (or 'rotate' after a recipients change)"
    [ -f "$template" ] || die "env template $template not found"
    list="$(recipients "$p")"
    need_sops
    tmpd="$(private_tmp)"
    # The new file is staged NEXT TO the target (same filesystem), so the final mv is an atomic rename.
    stage="$secrets_dir/.$p.enc.env.tmp.$$"
    trap 'rm -rf "$tmpd" "$stage"' EXIT
    # Comments and blank lines are dropped: a comment would be plaintext inside the encrypted file.
    grep -vE '^[[:space:]]*(#|$)' "$template" >"$tmpd/in.env" || true
    # Every profile: generate the three secrets nobody should invent (the database password, the same password
    # inside DATABASE_URL, the cursor key). Values that come from outside (SMTP_PASSWORD, API keys, host names)
    # stay placeholders for `edit`. The values travel through the environment, never through argv.
    {
      command -v openssl >/dev/null 2>&1 || die "openssl is not installed (needed to generate the secrets)"
      PROFILE="$p" PW="$(openssl rand -hex 16)" CK="$(openssl rand -base64 32)" awk '
        /^APP_ENV=/ { print "APP_ENV=" ENVIRON["PROFILE"]; next }
        /^POSTGRES_PASSWORD=CHANGE_ME$/ { print "POSTGRES_PASSWORD=" ENVIRON["PW"]; next }
        /^CURSOR_KEY=CHANGE_ME$/ { print "CURSOR_KEY=" ENVIRON["CK"]; next }
        /^DATABASE_URL=/ { sub(/:CHANGE_ME@/, ":" ENVIRON["PW"] "@") }
        { print }' "$tmpd/in.env" >"$tmpd/gen.env" || die "could not generate the secrets"
      mv "$tmpd/gen.env" "$tmpd/in.env"
    }
    mkdir -p "$secrets_dir"
    sops encrypt --age "$list" --input-type dotenv --output-type dotenv "$tmpd/in.env" >"$stage"
    mv "$stage" "$target"
    if [ "$p" = local-dev ]; then
      printf 'Created %s with generated POSTGRES_PASSWORD, DATABASE_URL and CURSOR_KEY. Nothing to fill in: run make up-local-dev.\n' "$target"
    else
      printf 'Created %s with generated POSTGRES_PASSWORD, DATABASE_URL and CURSOR_KEY. Run scripts/secrets.sh edit %s to fill the rest (SMTP, host names, API keys).\n' "$target" "$p"
    fi
    ;;

  edit)
    p="$(profile_arg "${1:-}")"
    [ -f "$secrets_dir/$p.enc.env" ] || die "$secrets_dir/$p.enc.env does not exist: run 'init $p' first"
    need_sops
    # sops edit keeps its own temporary plaintext (a 0700 directory in the system temp dir, on disk or not
    # depending on the machine); that part is outside this script's control.
    exec sops edit --input-type dotenv --output-type dotenv "$secrets_dir/$p.enc.env"
    ;;

  decrypt)
    p="$(profile_arg "${1:-}")"
    force=0
    [ "${2:-}" = "--force" ] && force=1
    src="$secrets_dir/$p.enc.env"
    dest="$out_dir/.env.$p"
    [ -f "$src" ] || die "$src does not exist"
    [ "$force" -eq 1 ] || [ ! -e "$dest" ] || die "$dest exists: refusing to overwrite it (use --force)"
    need_sops
    mkdir -p "$out_dir"
    partial="$dest.partial.$$"
    trap 'rm -f "$partial"' EXIT
    sops_decrypt "$src" "$partial"
    chmod 600 "$partial"
    mv "$partial" "$dest"
    printf 'Wrote %s (mode 600, git-ignored). It holds plaintext secrets: do not copy it anywhere.\n' "$dest"
    ;;

  rotate)
    p="$(profile_arg "${1:-}")"
    src="$secrets_dir/$p.enc.env"
    [ -f "$src" ] || die "$src does not exist"
    list="$(recipients "$p")"
    need_sops
    tmpd="$(private_tmp)"
    stage="$secrets_dir/.$p.enc.env.tmp.$$"
    trap 'rm -rf "$tmpd" "$stage"' EXIT
    sops_decrypt "$src" "$tmpd/plain.env"
    sops encrypt --age "$list" --input-type dotenv --output-type dotenv "$tmpd/plain.env" >"$stage"
    mv "$stage" "$src"
    printf 'Re-encrypted %s for the current recipients with a fresh data key.\n' "$src"
    ;;

  check)
    exec "$root/scripts/check-secrets-encrypted.sh" "$secrets_dir"
    ;;

  *) usage ;;
esac
