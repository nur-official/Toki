# Toki Voice Connect — Security Specification

## 1. Data Invariants
1. **Strict PII Isolation**: Emails, FCM tokens, and user preferences reside strictly in `/users/{uid}/private/info` and are readable/writable only by `request.auth.uid == uid`.
2. **Exact-Match Discovery Only**: `/users` and `/toki_ids` forbid blanket `list` scraping. Users can only `get` a specific `/toki_ids/{tokiId}` document.
3. **Friend Request Integrity**: A user cannot request themselves (`fromUid != toUid`), cannot create a duplicate request for the same deterministic ID (`${fromUid}_${toUid}`), and cannot send a request to a user who blocked them.
4. **Hard 3-Friend Cap**: Each user's `friendCount` is bounded strictly to `0 <= friendCount <= 3`. Only accepted participants of an active friendship can increment/decrement atomically inside the same batch that creates or removes/blocks the friendship.
5. **Accepted Friends Only Messaging**: Creating a message in `/conversations/{conversationId}/messages/{messageId}` requires `friendships/{conversationId}` to exist with `status == 'active'`, `senderId == request.auth.uid`, and neither participant blocking the other.
6. **Separate Voice Identities**: `/voice_profile/{uid}` is strictly owner-read and owner-write. Server-side synthesis routes verify the Firebase ID token and exclusively use the authenticated sender's enrolled voice profile.
7. **Server Timestamps & Bounded Payloads**: All `createdAt` / `updatedAt` fields must equal `request.time`. Every string and audio base64 field enforces strict size limits.

## 2. Dirty Dozen Attack Payloads (Expected: `PERMISSION_DENIED`)
1. Reading another user's `/users/{otherUid}/private/info` containing email/FCM token.
2. Blanket `list` query on `/users` or `/toki_ids` to enumerate all users.
3. Creating a `friend_requests` document with `fromUid` spoofed to another UID.
4. Sending a friend request to oneself (`fromUid == toUid`).
5. Creating a `friend_requests` doc with an extra shadow field (`isAdmin: true`).
6. Accepting a friend request while injecting `friendCount: 4` on `users/{uid}`.
7. Creating a `messages` document when no active `friendships/{conversationId}` exists.
8. Creating a `messages` document with `senderId` spoofed to the friend's UID.
9. Reading another user's `/voice_profile/{otherUid}` to steal their `providerVoiceId`.
10. Updating another user's `/voice_profile/{otherUid}` to set `useCustomVoice: true`.
11. Injecting a client-backdated `createdAt` timestamp on a message or profile.
12. Uploading an oversized audio clip (`audioBase64.size() > 750000`) to exhaust Firestore document limits.
