import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { explainBackendError } from "./public-error";
import { clearScanJobsForUser } from "./scan.functions";
import {
  AuthError, changePassword, completeGoogleLogin, createAccount, createPromo, deleteAccount, exportAccountData,
  getCurrentUser, googleLoginUrl, listPromoCodes, redeemPromo, requireUser, setPromoActive, signIn, signOut, updateProfile,
} from "./auth.server";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
async function safe<T>(operation: () => T | Promise<T>): Promise<Result<T>> {
  try { return { ok: true, data: await operation() }; }
  catch (error) {
    if (error instanceof AuthError) return { ok: false, error: error.message };
    if (error instanceof Error && /unique constraint/i.test(error.message)) return { ok: false, error: "An account or promo code with those details already exists." };
    console.error(error);
    return { ok: false, error: explainBackendError(error, "The account request could not be completed. Check the details and try again.") };
  }
}

const passwordSchema = z.string().min(12).max(200);
export const currentUserFn = createServerFn({ method: "POST" }).handler(() => getCurrentUser());
export const signUpFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ email: z.string().email().max(254), displayName: z.string().trim().min(2).max(100), password: passwordSchema }).parse(d))
  .handler(({ data }) => safe(() => createAccount(data)));
export const signInFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ login: z.string().trim().min(1).max(254), password: z.string().min(1).max(200) }).parse(d))
  .handler(({ data }) => safe(() => signIn(data.login, data.password)));
export const signOutFn = createServerFn({ method: "POST" }).handler(() => signOut());
export const googleStartFn = createServerFn({ method: "POST" }).handler(() => safe(() => googleLoginUrl()));
export const googleCompleteFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ code: z.string().min(1).max(4096), state: z.string().min(1).max(256) }).parse(d))
  .handler(({ data }) => safe(() => completeGoogleLogin(data.code, data.state)));
export const profileUpdateFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ email: z.string().email().max(254), displayName: z.string().trim().min(2).max(100), password: z.string().max(200) }).parse(d))
  .handler(({ data }) => safe(() => updateProfile(requireUser().id, data)));
export const passwordChangeFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ currentPassword: z.string().max(200), newPassword: passwordSchema }).parse(d))
  .handler(({ data }) => safe(() => changePassword(requireUser().id, data.currentPassword, data.newPassword)));
export const changePasswordFn = passwordChangeFn;
export const accountDeleteFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ password: z.string().min(1).max(200), confirmation: z.string().max(20) }).parse(d))
  .handler(({ data }) => safe(() => {
    const userId = requireUser().id;
    const result = deleteAccount(userId, data.password, data.confirmation);
    clearScanJobsForUser(userId);
    return result;
  }));
export const accountExportFn = createServerFn({ method: "POST" })
  .handler(() => safe(() => exportAccountData(requireUser().id)));
export const promoRedeemFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ code: z.string().trim().min(3).max(40) }).parse(d))
  .handler(({ data }) => safe(() => redeemPromo(requireUser().id, data.code)));
export const promoListFn = createServerFn({ method: "POST" }).handler(() => safe(() => listPromoCodes()));
export const promoCreateFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/), plan: z.enum(["Starter", "Pro"]), durationDays: z.number().int().min(1).max(3650), maxRedemptions: z.number().int().min(1).max(100000).nullable(), expiresAt: z.number().int().nullable() }).parse(d))
  .handler(({ data }) => safe(() => createPromo(data, requireUser(true).id)));
export const promoToggleFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ code: z.string().min(3).max(40), active: z.boolean() }).parse(d))
  .handler(({ data }) => safe(() => { requireUser(true); return setPromoActive(data.code, data.active); }));
