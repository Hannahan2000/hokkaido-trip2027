import { Injectable, NgZone } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  setDoc,
  onSnapshot
} from 'firebase/firestore';

export interface Activity {
  id: number;
  time: string;
  title: string;
  location?: string;
  mapUrl?: string;
  note?: string;
  transit?: string;
  type: 'flight' | 'hotel' | 'food' | 'spot' | 'transport' | 'taxi';
}

export interface DayPlan {
  dayId: number | string;
  date: string;
  title: string;
  activities: Activity[];
  backups: Activity[];
  areaSummary?: string;
  mapQuery?: string;
}

const firebaseConfig = {
  apiKey: "AIzaSyA6H0A49ipC3VV4iWfjDmZBYhldyBS48Ns",
  authDomain: "hokkaido-trip2027.firebaseapp.com",
  databaseURL: "https://hokkaido-trip2027-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "hokkaido-trip2027",
  storageBucket: "hokkaido-trip2027.firebasestorage.app",
  messagingSenderId: "462408971867",
  appId: "1:462408971867:web:7f28a18be31bcc7f0eb17e",
  measurementId: "G-0JX10SPZCP"
};

@Injectable({ providedIn: 'root' })
export class ItineraryService {
  private app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  private db = getFirestore(this.app);
  private planDocRef = doc(this.db, 'hokkaido_2027_itinerary', 'plan');

  // undefined = 尚未收到遠端回傳；null = 雲端尚未建立資料；DayPlan[] = 雲端最新行程
  private remoteDaysSubject = new BehaviorSubject<DayPlan[] | null | undefined>(undefined);
  remoteDays$ = this.remoteDaysSubject.asObservable();

  constructor(private ngZone: NgZone) {
    this.listenRealtime();
  }

  private listenRealtime() {
    onSnapshot(
      this.planDocRef,
      (snapshot) => {
        this.ngZone.run(() => {
          if (snapshot.exists()) {
            const data = snapshot.data() as { days?: DayPlan[] };
            this.remoteDaysSubject.next(Array.isArray(data?.days) ? data.days : null);
          } else {
            this.remoteDaysSubject.next(null);
          }
        });
      },
      (err) => {
        console.warn('Firestore itinerary sync error (using local cache):', err);
      }
    );
  }

  async saveDays(days: DayPlan[]): Promise<void> {
    // 過濾掉 undefined 欄位，避免 Firestore setDoc 報錯
    const sanitized: DayPlan[] = JSON.parse(JSON.stringify(days));
    await setDoc(this.planDocRef, {
      days: sanitized,
      updatedAt: Date.now()
    });
  }
}
