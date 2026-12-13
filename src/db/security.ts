import { db } from './index.ts';
import {
  carePlans,
  careTasks,
  securityAuditLogs,
  users,
  userSecurityProfiles,
} from './schema.ts';
import { desc, eq } from 'drizzle-orm';

export async function getOrCreateSecurityProfile(uid: string) {
  const existing = await db
    .select()
    .from(userSecurityProfiles)
    .where(eq(userSecurityProfiles.uid, uid))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  const [created] = await db
    .insert(userSecurityProfiles)
    .values({
      uid,
      totpEnabled: false,
      stepUpRequiredForTx: true,
      consentEssential: true,
      consentAiDiagnosis: true,
      consentLocationWeather: true,
      consentPushAlerts: false,
    })
    .onConflictDoNothing({ target: userSecurityProfiles.uid })
    .returning();

  if (created) return created;

  const [refetched] = await db
    .select()
    .from(userSecurityProfiles)
    .where(eq(userSecurityProfiles.uid, uid))
    .limit(1);
  return refetched;
}

export async function savePendingTotpSecret(uid: string, encryptedSecret: string) {
  await getOrCreateSecurityProfile(uid);
  const [updated] = await db
    .update(userSecurityProfiles)
    .set({
      totpPendingEncryptedSecret: encryptedSecret,
      updatedAt: new Date(),
    })
    .where(eq(userSecurityProfiles.uid, uid))
    .returning();
  return updated;
}

export async function activateTotp(
  uid: string,
  encryptedSecret: string,
  recoveryCodeHashesJson: string,
  matchedStep: number
) {
  await getOrCreateSecurityProfile(uid);
  const [updated] = await db
    .update(userSecurityProfiles)
    .set({
      totpEnabled: true,
      totpEncryptedSecret: encryptedSecret,
      totpPendingEncryptedSecret: null,
      lastUsedTotpStep: matchedStep,
      recoveryCodeHashes: recoveryCodeHashesJson,
      updatedAt: new Date(),
    })
    .where(eq(userSecurityProfiles.uid, uid))
    .returning();
  return updated;
}

export async function disableTotp(uid: string) {
  await getOrCreateSecurityProfile(uid);
  const [updated] = await db
    .update(userSecurityProfiles)
    .set({
      totpEnabled: false,
      totpEncryptedSecret: null,
      totpPendingEncryptedSecret: null,
      lastUsedTotpStep: null,
      recoveryCodeHashes: null,
      updatedAt: new Date(),
    })
    .where(eq(userSecurityProfiles.uid, uid))
    .returning();
  return updated;
}

export async function updateLastUsedTotpStep(uid: string, step: number) {
  await db
    .update(userSecurityProfiles)
    .set({
      lastUsedTotpStep: step,
      updatedAt: new Date(),
    })
    .where(eq(userSecurityProfiles.uid, uid));
}

export async function updateRecoveryCodeHashes(uid: string, hashesJson: string) {
  await db
    .update(userSecurityProfiles)
    .set({
      recoveryCodeHashes: hashesJson,
      updatedAt: new Date(),
    })
    .where(eq(userSecurityProfiles.uid, uid));
}

export async function updateSecurityPreferences(
  uid: string,
  input: {
    consentAiDiagnosis?: boolean;
    consentLocationWeather?: boolean;
    consentPushAlerts?: boolean;
    stepUpRequiredForTx?: boolean;
  }
) {
  await getOrCreateSecurityProfile(uid);
  const patch: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  if (typeof input.consentAiDiagnosis === 'boolean') {
    patch.consentAiDiagnosis = input.consentAiDiagnosis;
    patch.consentUpdatedAt = new Date();
  }
  if (typeof input.consentLocationWeather === 'boolean') {
    patch.consentLocationWeather = input.consentLocationWeather;
    patch.consentUpdatedAt = new Date();
  }
  if (typeof input.consentPushAlerts === 'boolean') {
    patch.consentPushAlerts = input.consentPushAlerts;
    patch.consentUpdatedAt = new Date();
  }
  if (typeof input.stepUpRequiredForTx === 'boolean') {
    patch.stepUpRequiredForTx = input.stepUpRequiredForTx;
  }

  const [updated] = await db
    .update(userSecurityProfiles)
    .set(patch)
    .where(eq(userSecurityProfiles.uid, uid))
    .returning();
  return updated;
}

export async function appendSecurityAuditLog(
  uid: string,
  eventType: string,
  summary: string,
  ipHint?: string
) {
  try {
    await db.insert(securityAuditLogs).values({
      uid,
      eventType: String(eventType).slice(0, 64),
      summary: String(summary).slice(0, 300),
      ipHint: ipHint ? String(ipHint).slice(0, 64) : 'local',
    });
  } catch (err) {
    console.warn('Could not persist security audit log:', err);
  }
}

export async function getSecurityAuditLogs(uid: string, limit = 20) {
  return await db
    .select({
      id: securityAuditLogs.id,
      eventType: securityAuditLogs.eventType,
      summary: securityAuditLogs.summary,
      ipHint: securityAuditLogs.ipHint,
      createdAt: securityAuditLogs.createdAt,
    })
    .from(securityAuditLogs)
    .where(eq(securityAuditLogs.uid, uid))
    .orderBy(desc(securityAuditLogs.createdAt))
    .limit(limit);
}

export async function eraseAllUserCloudSqlData(uid: string) {
  await db.transaction(async (tx) => {
    await tx.delete(careTasks).where(eq(careTasks.userId, uid));
    await tx.delete(carePlans).where(eq(carePlans.userId, uid));
    await tx.delete(securityAuditLogs).where(eq(securityAuditLogs.uid, uid));
    await tx.delete(userSecurityProfiles).where(eq(userSecurityProfiles.uid, uid));
    await tx.delete(users).where(eq(users.uid, uid));
  });
}
