#!/usr/bin/env bash
# One-time setup: lets GitHub Actions deploy to Azure without a stored secret.
#
#   .github/azure/setup-oidc.sh [github-owner/repo]
#
# Creates a user-assigned managed identity that trusts GitHub's OIDC tokens
# for this repository's `production` environment (the deploy jobs declare
# `environment: production`, which is what puts that in the token's subject),
# and gives it Contributor on the two resource groups the workflows deploy
# to — nothing wider. Then prints the repository variables to add.
#
# The client ID goes in AZURE_DEPLOY_CLIENT_ID, not AZURE_CLIENT_ID: that one
# already holds the Graph app graph-check.yml signs in with.
#
# Re-runnable: existing identity, credential and role assignments are kept.

set -euo pipefail

REPO="${1:-njohnpaull1999/polaris}"
IDENTITY_RG="${IDENTITY_RG:-rg-polaris-api}"
IDENTITY_NAME="${IDENTITY_NAME:-id-polaris-github}"
TARGET_RGS=(${TARGET_RGS:-rg-polaris-api rg-polaris-migration})

SUB=$(az account show --query id -o tsv)
TENANT=$(az account show --query tenantId -o tsv)

az identity create -g "$IDENTITY_RG" -n "$IDENTITY_NAME" \
  --tags project=polaris purpose=github-deploy -o none

# GitHub sends one of two subject formats: the classic `repo:owner/name:...`,
# or, for repositories opted into immutable IDs, `repo:owner@<id>/name@<id>:...`.
# Registering both means sign-in works whichever one this repository uses.
SUBJECTS=("github-production=repo:${REPO}:environment:production")
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  IDS=$(gh api "repos/$REPO" --jq '"\(.owner.login)@\(.owner.id)/\(.name)@\(.id)"')
  SUBJECTS+=("github-production-ids=repo:${IDS}:environment:production")
else
  echo "gh not signed in: registering only the classic subject format" >&2
fi
for entry in "${SUBJECTS[@]}"; do
  name=${entry%%=*}
  if ! az identity federated-credential show -g "$IDENTITY_RG" --identity-name "$IDENTITY_NAME" \
       -n "$name" -o none 2>/dev/null; then
    az identity federated-credential create -g "$IDENTITY_RG" --identity-name "$IDENTITY_NAME" \
      -n "$name" \
      --issuer https://token.actions.githubusercontent.com \
      --subject "${entry#*=}" \
      --audiences api://AzureADTokenExchange -o none
  fi
done

PRINCIPAL=$(az identity show -g "$IDENTITY_RG" -n "$IDENTITY_NAME" --query principalId -o tsv)
CLIENT=$(az identity show -g "$IDENTITY_RG" -n "$IDENTITY_NAME" --query clientId -o tsv)

for rg in "${TARGET_RGS[@]}"; do
  scope="/subscriptions/$SUB/resourceGroups/$rg"
  # --assignee-object-id, not --assignee: the latter looks the principal up in
  # Entra ID first, which fails for a just-created identity until it replicates.
  if [ -z "$(az role assignment list --assignee-object-id "$PRINCIPAL" --scope "$scope" --role Contributor --query '[0].id' -o tsv)" ]; then
    az role assignment create --assignee-object-id "$PRINCIPAL" --assignee-principal-type ServicePrincipal \
      --role Contributor --scope "$scope" -o none
  fi
  echo "Contributor on $rg"
done

if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  gh variable set AZURE_DEPLOY_CLIENT_ID --repo "$REPO" --body "$CLIENT"
  gh variable set AZURE_TENANT_ID --repo "$REPO" --body "$TENANT"
  gh variable set AZURE_SUBSCRIPTION_ID --repo "$REPO" --body "$SUB"
  echo "Set AZURE_DEPLOY_CLIENT_ID, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID on $REPO"
else
  cat <<EOF

gh is not signed in, so add these yourself in GitHub -> $REPO -> Settings ->
Secrets and variables -> Actions -> Variables:

  AZURE_DEPLOY_CLIENT_ID $CLIENT
  AZURE_TENANT_ID        $TENANT
  AZURE_SUBSCRIPTION_ID  $SUB
EOF
fi

cat <<EOF

Optional secret DATABASE_URL: the API workflow then runs alembic migrations
before switching images, e.g.
  gh secret set DATABASE_URL --repo $REPO     (prompts for the value)
EOF
