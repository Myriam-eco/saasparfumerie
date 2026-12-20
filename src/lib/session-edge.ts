import { jwtVerify } from "jose";
import { cleSession } from "./secret";

export async function decrypt(token?: string) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, cleSession(), { algorithms: ["HS256"] });
    return payload as { userId: number; v?: number };
  } catch {
    return null;
  }
}
