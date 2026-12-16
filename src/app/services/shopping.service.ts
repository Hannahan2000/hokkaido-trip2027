import { Injectable, NgZone } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  orderBy
} from 'firebase/firestore';

export type ShoppingCategory = 'cosmetics' | 'souvenir' | 'fashion' | 'anime' | 'other';

export interface ShoppingItem {
  id?: string;
  owner?: string; // '邱' 或 '王'
  name: string;
  category: ShoppingCategory;
  dayTag: string;
  area: string;
  note: string;
  mapQuery?: string;
  done: boolean;
  createdAt: number;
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
export class ShoppingService {
  // 若已初始化過就直接沿用，避免 duplicate-app 錯誤
  private app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  private db = getFirestore(this.app);
  private colRef = collection(this.db, 'hokkaido_2027_shopping');

  private itemsSubject = new BehaviorSubject<ShoppingItem[]>([]);
  items$ = this.itemsSubject.asObservable();

  constructor(private ngZone: NgZone) {
    this.listenRealtime();
  }

  private listenRealtime() {
    const q = query(this.colRef, orderBy('createdAt', 'desc'));
    onSnapshot(q, (snapshot) => {
      const list: ShoppingItem[] = snapshot.docs.map(d => ({
        id: d.id,
        ...(d.data() as Omit<ShoppingItem, 'id'>)
      }));
      this.ngZone.run(() => this.itemsSubject.next(list));
    });
  }

  addItem(item: Omit<ShoppingItem, 'id'>) {
    return addDoc(this.colRef, item);
  }

  updateItem(id: string, data: Partial<ShoppingItem>) {
    const docRef = doc(this.db, 'hokkaido_2027_shopping', id);
    return updateDoc(docRef, data);
  }

  deleteItem(id: string) {
    const docRef = doc(this.db, 'hokkaido_2027_shopping', id);
    return deleteDoc(docRef);
  }
}
