export { AUTH_COOKIE, CSRF_COOKIE } from "@fluxo/shared";

/** Duração da sessão (cookie + JWT). A revogação é feita via `tokenVersion`. */
export const SESSION_DAYS = 30;
