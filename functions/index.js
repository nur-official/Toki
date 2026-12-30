const admin = require('firebase-admin');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');

admin.initializeApp();

const DATABASE_ID = 'ai-studio-tokiai-67fb1fb3-d784-4026-8388-640469e18cd9';

/**
 * Sends an FCM push notification whenever a new Voice Connect message is created.
 * Requires deploying to a Blaze-enabled Firebase project with Cloud Functions enabled.
 */
exports.notifyOnVoiceConnectMessage = onDocumentCreated(
  {
    document: 'conversations/{conversationId}/messages/{messageId}',
    database: DATABASE_ID,
  },
  async (event) => {
    const msg = event.data?.data();
    if (!msg || !msg.receiverId || !msg.senderName) return;

    const db = admin.firestore();
    const privateDoc = await db
      .collection('users')
      .doc(msg.receiverId)
      .collection('private')
      .doc('info')
      .get();

    const privateData = privateDoc.data();
    if (!privateData || !privateData.pushEnabled || !privateData.fcmToken) {
      return;
    }

    const isVoice = msg.hasAudio === true;
    const title = isVoice
      ? `New voice message from ${msg.senderName} on Toki.`
      : `New message from ${msg.senderName} on Toki.`;
    const body = isVoice
      ? msg.text
        ? msg.text.slice(0, 100)
        : 'Tap to listen in their voice.'
      : (msg.text || 'Open Toki to read.').slice(0, 120);

    await admin.messaging().send({
      token: privateData.fcmToken,
      notification: { title, body },
      data: {
        type: 'voice_connect_message',
        conversationId: String(msg.conversationId || event.params.conversationId),
        senderId: String(msg.senderId || ''),
        senderName: String(msg.senderName || ''),
      },
      android: {
        priority: 'high',
        notification: {
          channelId: 'toki_voice_connect',
          sound: 'default',
        },
      },
    });
  }
);
