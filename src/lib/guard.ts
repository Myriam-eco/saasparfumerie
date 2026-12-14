import "server-only";
import { redirect } from "next/navigation";
import { requireUser } from "./session";
import { can, type Permission } from "./permissions";

/** Exige une session et une permission ; renvoie l'utilisateur. */
export async function requirePermission(permission: Permission) {
  const user = await requireUser();
  if (!can(user.role, permission)) redirect("/?refus=1");
  return user;
}
