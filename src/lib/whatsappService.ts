import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { maskPhoneNumber, normalizePhoneDigits } from '../utils/whatsappCommands';

export interface WhatsAppPermissionsState {
  allowMusicControl: boolean;
  allowAiChat: boolean;
  allowSystemControl: boolean;
  speakReplies: boolean;
}

export interface WhatsAppConfigRecord extends WhatsAppPermissionsState {
  uid: string;
  linkedPhone: string;
  linkedPhoneMasked: string;
  linkedAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface WhatsAppLogRecord {
  logId: string;
  uid: string;
  commandType: string;
  text: string;
  reply: string;
  source: 'whatsapp' | 'tester';
  createdAt: Timestamp | null;
}

export interface WhatsAppServerStatus {
  ok: boolean;
  metaConfigured: boolean;
  webhookReady: boolean;
  replyApiReady: boolean;
  botPhoneNumber: string | null;
  webhookUrl: string;
  linkedPhoneMasked: string | null;
  isLinked: boolean;
  deviceOnline: boolean;
  pendingCode: string | null;
  pendingCodeExpiresAt: number | null;
  permissions: WhatsAppPermissionsState;
}

export const DEFAULT_WHATSAPP_PERMISSIONS: WhatsAppPermissionsState = {
  allowMusicControl: true,
  allowAiChat: true,
  allowSystemControl: true,
  speakReplies: false,
};

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return cleaned.length >= 3 ? cleaned : `wa-${Date.now()}`;
}

async function getAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function loadWhatsAppConfig(uid: string): Promise<WhatsAppConfigRecord | null> {
  const path = `users/${uid}/whatsapp_config/link`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'whatsapp_config', 'link'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid ?? uid),
      linkedPhone: String(data.linkedPhone ?? ''),
      linkedPhoneMasked: String(data.linkedPhoneMasked ?? ''),
      allowMusicControl: Boolean(data.allowMusicControl ?? true),
      allowAiChat: Boolean(data.allowAiChat ?? true),
      allowSystemControl: Boolean(data.allowSystemControl ?? true),
      speakReplies: Boolean(data.speakReplies ?? false),
      linkedAt: data.linkedAt instanceof Timestamp ? data.linkedAt : null,
      createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
      updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt : null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveWhatsAppConfig(
  uid: string,
  params: {
    linkedPhone: string;
    permissions: WhatsAppPermissionsState;
    hasExisting: boolean;
  }
): Promise<void> {
  const path = `users/${uid}/whatsapp_config/link`;
  const cleanPhone = normalizePhoneDigits(params.linkedPhone);
  const masked = cleanPhone ? maskPhoneNumber(cleanPhone) : '';
  const ref = doc(db, 'users', uid, 'whatsapp_config', 'link');

  try {
    if (params.hasExisting) {
      await updateDoc(ref, {
        linkedPhone: cleanPhone,
        linkedPhoneMasked: masked,
        allowMusicControl: params.permissions.allowMusicControl,
        allowAiChat: params.permissions.allowAiChat,
        allowSystemControl: params.permissions.allowSystemControl,
        speakReplies: params.permissions.speakReplies,
        linkedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        linkedPhone: cleanPhone,
        linkedPhoneMasked: masked,
        allowMusicControl: params.permissions.allowMusicControl,
        allowAiChat: params.permissions.allowAiChat,
        allowSystemControl: params.permissions.allowSystemControl,
        speakReplies: params.permissions.speakReplies,
        linkedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, params.hasExisting ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function loadWhatsAppLogs(uid: string): Promise<WhatsAppLogRecord[]> {
  const path = `users/${uid}/whatsapp_logs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'whatsapp_logs'),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        logId: String(data.logId ?? d.id),
        uid: String(data.uid ?? uid),
        commandType: String(data.commandType ?? 'chat').slice(0, 40),
        text: String(data.text ?? '').slice(0, 1200),
        reply: String(data.reply ?? '').slice(0, 1500),
        source: data.source === 'whatsapp' ? 'whatsapp' : 'tester',
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function appendWhatsAppLog(
  uid: string,
  entry: {
    logId: string;
    commandType: string;
    text: string;
    reply: string;
    source: 'whatsapp' | 'tester';
  }
): Promise<void> {
  const safeId = sanitizeDocId(entry.logId);
  const path = `users/${uid}/whatsapp_logs/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'whatsapp_logs', safeId), {
      logId: safeId,
      uid,
      commandType: entry.commandType.trim().slice(0, 40) || 'chat',
      text: entry.text.trim().slice(0, 1200) || '(empty)',
      reply: entry.reply.slice(0, 1500),
      source: entry.source,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteWhatsAppLogs(uid: string, logIds: string[]): Promise<void> {
  for (const rawId of logIds) {
    const id = sanitizeDocId(rawId);
    const path = `users/${uid}/whatsapp_logs/${id}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'whatsapp_logs', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }
}

export async function fetchWhatsAppStatus(): Promise<WhatsAppServerStatus> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/whatsapp/status', { headers });
  const data = (await res.json().catch(() => ({}))) as WhatsAppServerStatus & { message?: string };
  if (!res.ok) throw new Error(data.message || 'Could not load WhatsApp status.');
  return data;
}

export async function requestWhatsAppLinkCode(): Promise<{
  code: string;
  expiresAt: number;
  waDeepLink: string | null;
  botPhoneNumber: string | null;
}> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/whatsapp/link-code', { method: 'POST', headers });
  const data = (await res.json().catch(() => ({}))) as {
    code?: string;
    expiresAt?: number;
    waDeepLink?: string | null;
    botPhoneNumber?: string | null;
    message?: string;
  };
  if (!res.ok || !data.code || !data.expiresAt) {
    throw new Error(data.message || 'Could not generate a link code.');
  }
  return {
    code: data.code,
    expiresAt: data.expiresAt,
    waDeepLink: data.waDeepLink ?? null,
    botPhoneNumber: data.botPhoneNumber ?? null,
  };
}

export async function syncLinkedPhoneToServer(phoneNumber: string): Promise<{ linkedPhoneMasked: string }> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/whatsapp/link-phone', {
    method: 'POST',
    headers,
    body: JSON.stringify({ phoneNumber }),
  });
  const data = (await res.json().catch(() => ({}))) as { linkedPhoneMasked?: string; message?: string };
  if (!res.ok || !data.linkedPhoneMasked) {
    throw new Error(data.message || 'Could not save WhatsApp number.');
  }
  return { linkedPhoneMasked: data.linkedPhoneMasked };
}

export async function unlinkWhatsAppOnServer(): Promise<void> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/whatsapp/unlink', { method: 'POST', headers });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(data.message || 'Could not disconnect WhatsApp.');
  }
}

export async function syncPermissionsToServer(permissions: WhatsAppPermissionsState): Promise<void> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/whatsapp/settings', {
    method: 'POST',
    headers,
    body: JSON.stringify(permissions),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(data.message || 'Could not update permissions.');
  }
}

export async function sendWhatsAppTestCommand(text: string): Promise<{
  kind: string;
  reply: string;
  deliveredToDevice: boolean;
}> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/whatsapp/command', {
    method: 'POST',
    headers,
    body: JSON.stringify({ text }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    kind?: string;
    reply?: string;
    deliveredToDevice?: boolean;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(data.message || 'Could not send command.');
  }
  return {
    kind: data.kind || 'chat',
    reply: data.reply || '',
    deliveredToDevice: Boolean(data.deliveredToDevice),
  };
}
