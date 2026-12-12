export { AUTH_COOKIE, CSRF_COOKIE } from "@stash/shared";

/** Duração da sessão (cookie + JWT). A revogação é feita via `tokenVersion`. */
export const SESSION_DAYS = 30;
