/**
 * Signing in through Keycloak, the new Open Food Facts auth server
 * (https://github.com/openfoodfacts/openfoodfacts-auth).
 *
 * The legacy flow reads the `session` cookie Open Food Facts sets on its
 * shared domain. A Keycloak login made from this app does not set that cookie
 * - only Open Food Facts' own sign-in callback does - so in this mode the app
 * holds an OAuth access token instead (authorization code + PKCE, as a public
 * client: there is no secret to keep), and sends it as a Bearer token to the
 * NutriPatrol API, which validates it against Keycloak.
 *
 * Opt-in: nothing here does anything unless VITE_KEYCLOAK_URL is set, so a
 * deployment without a Keycloak client keeps the cookie flow untouched. Dev
 * mode still takes precedence over both - see keycloakMode.
 */

import axios from "axios";
import Keycloak from "keycloak-js";
import { devMode } from "./devAuth";

const keycloakUrl = import.meta.env.VITE_KEYCLOAK_URL;

/**
 * Whether this build signs in through Keycloak rather than the OFF cookie.
 *
 * Never in dev mode: its account switcher fakes the user outright, and a real
 * token travelling alongside the fake identity would only blur which of the
 * two the API acted on.
 */
export const keycloakMode = Boolean(keycloakUrl) && !devMode;

// Created only in Keycloak mode: the constructor validates its config, and an
// instance with no URL would throw at import time in every other build.
const keycloak = keycloakMode
  ? new Keycloak({
      url: keycloakUrl,
      // Every Open Food Facts user lives in this realm; "master" only holds
      // the Keycloak administrators.
      realm: import.meta.env.VITE_KEYCLOAK_REALM || "openfoodfacts",
      clientId: import.meta.env.VITE_KEYCLOAK_CLIENT_ID,
    })
  : null;

// Below this many seconds of validity left, a token is refreshed before use.
// Access tokens live 5 minutes, and the API must not receive one that expires
// on the way.
const MIN_VALIDITY_SECONDS = 30;

/**
 * Picks up an existing Keycloak session, if any, without leaving the page.
 *
 * `check-sso` rather than `login-required`: the flag form and the landing
 * page are public, so a visitor without a session must still get the app -
 * the login page is where signing in is asked for. The silent check runs in
 * a hidden iframe (public/silent-check-sso.html), so a visitor who is not
 * signed in is not bounced through Keycloak on every page load.
 *
 * Must settle before the first render: the authProvider answers from the
 * instance's state, and answering before the check is done would send a
 * signed-in user to the login page.
 */
export async function initKeycloak(): Promise<void> {
  if (!keycloak) return;
  try {
    await keycloak.init({
      onLoad: "check-sso",
      pkceMethod: "S256",
      silentCheckSsoRedirectUri: `${window.location.origin}/silent-check-sso.html`,
      // The session-status iframe polls Keycloak every few seconds and is
      // blocked outright by browsers that partition third-party cookies;
      // expiry is already noticed when a refresh fails (see freshToken).
      checkLoginIframe: false,
    });
  } catch (error) {
    // Keycloak unreachable or misconfigured: the app still works for public
    // pages, and the login page is where the user will find out.
    console.error("Keycloak initialisation failed", error);
  }
}

/**
 * An access token valid for at least MIN_VALIDITY_SECONDS more, or null when
 * nobody is signed in or the session can no longer be refreshed.
 */
export async function freshToken(): Promise<string | null> {
  if (!keycloak?.authenticated) return null;
  try {
    await keycloak.updateToken(MIN_VALIDITY_SECONDS);
    return keycloak.token ?? null;
  } catch {
    // The refresh token itself has expired (SSO idle or max lifetime) or was
    // revoked by a logout elsewhere: the user is signed out, so forget the
    // tokens rather than keep sending ones the API will refuse.
    keycloak.clearToken();
    return null;
  }
}

/** The signed-in user's Keycloak subject and username, or null. */
export function keycloakUser(): { subject: string; username: string } | null {
  if (!keycloak?.authenticated || !keycloak.subject) return null;
  // `preferred_username` is the Open Food Facts user id - the same claim
  // Product Opener and the NutriPatrol API read it from.
  const username = keycloak.tokenParsed?.preferred_username;
  if (typeof username !== "string") return null;
  return { subject: keycloak.subject, username };
}

/** Sends the user to Keycloak, and back to the page they were on. */
export function keycloakLogin(redirectUri = window.location.href): Promise<void> {
  if (!keycloak) return Promise.resolve();
  return keycloak.login({ redirectUri });
}

/**
 * Ends the Keycloak session - for every Open Food Facts app sharing it, which
 * is what an explicit "Logout" means - and comes back to this app's root.
 */
export function keycloakLogout(): Promise<void> {
  if (!keycloak) return Promise.resolve();
  return keycloak.logout({ redirectUri: window.location.origin });
}

/**
 * Makes every NutriPatrol API call carry the user's access token.
 *
 * An interceptor rather than `axios.defaults`, for the same reason as
 * installDevAuth: only requests to the API get the header. The flag form
 * loads product data and images straight from Open Food Facts, and an
 * Authorization header on those would add a CORS preflight for nothing.
 *
 * The token is refreshed here, right before it is needed, which is what keeps
 * a moderator who leaves the tab open signed in: there is no background timer
 * to fall asleep with the tab.
 */
export function installKeycloakAuth(): void {
  if (!keycloakMode) return;
  const apiUrl = import.meta.env.VITE_API_URL;

  axios.interceptors.request.use(async (config) => {
    if (!config.url?.startsWith(apiUrl)) return config;
    const token = await freshToken();
    if (token) config.headers.set("Authorization", `Bearer ${token}`);
    return config;
  });
}
