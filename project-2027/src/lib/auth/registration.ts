import "server-only";
import { count } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { signupCode } from "@/lib/env";

/** "first": nenhuma conta ainda; "code": exige SIGNUP_CODE; "closed": cadastro fechado. */
export async function registrationState(): Promise<"first" | "code" | "closed"> {
  const [row] = await db.select({ total: count() }).from(users);
  if ((row?.total ?? 0) === 0) return "first";
  return signupCode() ? "code" : "closed";
}
