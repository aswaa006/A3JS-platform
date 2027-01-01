export interface GitHubAppConfig {
  appId: string;
  appSlug: string;
  clientId: string;
  clientSecret: string;
  privateKey: string;
  webhookSecret: string;
  stateSigningSecret: string;
  isOAuthConfigured: boolean;
  isAppConfigured: boolean;
  isWebhookConfigured: boolean;
}

export function getGitHubAppConfig(): GitHubAppConfig {
  const appId = process.env.GITHUB_APP_ID ?? "";
  const appSlug = process.env.GITHUB_APP_SLUG ?? "a3js-platform";
  const clientId = process.env.GITHUB_CLIENT_ID ?? "";
  const clientSecret = process.env.GITHUB_CLIENT_SECRET ?? "";
  const privateKey = (process.env.GITHUB_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");
  const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET ?? "";
  const stateSigningSecret =
    process.env.STATE_SIGNING_SECRET ?? webhookSecret ?? clientSecret;

  return {
    appId,
    appSlug,
    clientId,
    clientSecret,
    privateKey,
    webhookSecret,
    stateSigningSecret,
    isOAuthConfigured: Boolean(clientId && clientSecret && stateSigningSecret),
    isAppConfigured: Boolean(appId && privateKey),
    isWebhookConfigured: Boolean(webhookSecret),
  };
}
