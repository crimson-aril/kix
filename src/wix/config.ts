/**
 * Wix Connection Configuration
 * Note: May be overwritten by `install/deploy.mjs` during deployment.
 *
 * - `null`: Ambient auth for Wix-managed Astro (`@wix/astro` handles SDK calls automatically).
 * - `string`: Public OAuth Client ID for standalone setups (safe to expose; mints visitor tokens only).
 */
const clientId: string | null =
  import.meta.env.PUBLIC_WIX_CLIENT_ID || import.meta.env.WIX_CLIENT_ID || null;

export const WIX_CLIENT_ID: string | null = clientId;

// Legacy alias kept for backward compatibility so older member modules still compile.
export const WIX_MEMBERS_CLIENT_ID: string | null = clientId;
