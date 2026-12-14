import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { getStorage, FirebaseStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyA5LKCdMNiO651ytnQGJ8O8Vye0I6HuBdo',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'pdf-doc-8a5d7.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'pdf-doc-8a5d7',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'pdf-doc-8a5d7.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '10209200213',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:10209200213:web:0aa2bc9cc9813b260bacdc',
};

let app: FirebaseApp;
let auth: Auth;
let db: Firestore;
let storage: FirebaseStorage;
let googleProvider: GoogleAuthProvider;

if (typeof window !== 'undefined') {
  app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
  auth = getAuth(app);
  db = getFirestore(app);
  storage = getStorage(app);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
}

export { app, auth, db, storage, googleProvider, firebaseConfig };
