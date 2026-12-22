import { matchPath } from "react-router";
import type { AuthUser } from "./api/auth";
import { workspaceAccess } from "./workspaceNavigation";

export type LoginIdentity = "family" | "volunteer" | "commander";

export function workspaceLoginPath(next: string, identity?: LoginIdentity) {
  const params = new URLSearchParams({ next });
  if (identity) params.set("role", identity);
  return `/login?${params}`;
}

export function loginIdentityForPath(
  pathname: string,
): LoginIdentity | undefined {
  if (pathname === "/family" || pathname.startsWith("/family/"))
    return "family";
  if (pathname === "/volunteer") return "volunteer";
  if (
    pathname === "/command" ||
    pathname.startsWith("/command/") ||
    pathname.startsWith("/admin/")
  )
    return "commander";
}

export function workspaceLoginDestination(user: AuthUser, next: string | null) {
  const access = workspaceAccess(user);
  const base = "https://angui.invalid";
  let target: URL | null = null;
  if (next?.startsWith("/")) {
    try {
      target = new URL(next, base);
    } catch {
      /* Fall back to the account workspace below. */
    }
  }

  // Restrict login return targets to the internal routes the account can open.
  if (target?.origin === base) {
    const { pathname, search, hash } = target;
    const destination = pathname + search + hash;
    if (pathname === "/" || pathname === "/profile") return destination;
    if (pathname === "/learning" && access.learning) return destination;
    if (
      (pathname === "/admin/access-requests" ||
        pathname === "/admin/learning") &&
      access.admin
    )
      return destination;
    if (pathname === "/volunteer" && access.volunteer) return destination;
    if (
      access.commander &&
      (pathname === "/command" || matchPath("/command/cases/:caseId", pathname))
    )
      return destination;
    if (
      access.family &&
      (pathname === "/family" ||
        pathname === "/family/intake" ||
        matchPath("/family/cases/:caseId", pathname))
    )
      return destination;
  }

  if (access.admin) return "/";
  if (user.account_type === "learner") return "/learning";
  if (access.commander) return "/command";
  if (access.volunteer) return "/volunteer";
  return "/family";
}
