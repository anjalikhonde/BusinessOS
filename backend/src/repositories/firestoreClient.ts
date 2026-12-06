import admin from 'firebase-admin';
import { config } from '../config/env';

let initialized = false;

export function getFirebaseAdmin(): typeof admin | null {
  if (!config.firebaseProjectId) return null;
  if (!initialized) {
    if (admin.apps.length === 0) {
      admin.initializeApp({
        projectId: config.firebaseProjectId,
      });
    }
    initialized = true;
  }
  return admin;
}
