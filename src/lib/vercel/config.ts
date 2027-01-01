export interface VercelOAuthConfig {
  clientId: string;
  clientSecret: string;
  integrationSlug: string;
  webhookSecret: string;
  stateSigningSecret: string;
  encryptionSecret: string;
  isOAuthConfigured: boolean;
  isWebhookConfigured: boolean;
}

export function getVercelOAuthConfig(): VercelOAuthConfig {
  const clientId = process.env.VERCEL_CLIENT_ID ?? "";
  const clientSecret = process.env.VERCEL_CLIENT_SECRET ?? "";
  const integrationSlug = process.env.VERCEL_INTEGRATION_SLUG ?? "";
  const webhookSecret = process.env.VERCEL_WEBHOOK_SECRET ?? clientSecret;
  const stateSigningSecret =
    process.env.STATE_SIGNING_SECRET ??
    process.env.GITHUB_WEBHOOK_SECRET ??
    clientSecret;
  const encryptionSecret =
    process.env.VERCEL_TOKEN_ENCRYPTION_KEY ??
    stateSigningSecret ??
    clientSecret;

  return {
    clientId,
    clientSecret,
    integrationSlug,
    webhookSecret,
    stateSigningSecret,
    encryptionSecret,
    isOAuthConfigured: Boolean(clientId && clientSecret && stateSigningSecret && encryptionSecret),
    isWebhookConfigured: Boolean(webhookSecret),
  };
}
