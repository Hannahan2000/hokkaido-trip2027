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


export type CategoryType = 'food' | 'shopping' | 'hotel' | 'flight' | 'ticket' | 'other';
export type CurrencyType = 'JPY' | 'TWD';
export type SplitMode = 'equal' | 'advance' | 'self' | 'custom';

export interface Expense {
  id?: string;
  title: string;
  category: CategoryType;
  currency: CurrencyType;
  amount: number;
  taxRefund?: number;
  fee?: number;
  exchangeRate: number;
  payer: string;
  splitMode: SplitMode;
  customShares?: { [member: string]: number }; // 不等額分帳（填原幣金額）
  date: string; // '行前預約' 或 '03/05' ~ '03/13'
  note?: string;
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
export class LedgerService {
  private app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  private db = getFirestore(this.app);
  private colRef = collection(this.db, 'hokkaido_2027_expenses');

  private expensesSubject = new BehaviorSubject<Expense[]>([]);
  expenses$ = this.expensesSubject.asObservable();

  constructor(private ngZone: NgZone) {
    this.listenRealtime();
  }

  // 即時監聽遠端變化（朋友新增或修改時，畫面 1 秒內自動同步）
  private listenRealtime() {
    const q = query(this.colRef, orderBy('createdAt', 'desc'));
    onSnapshot(q, (snapshot) => {
      const list: Expense[] = snapshot.docs.map(d => ({
        id: d.id,
        ...(d.data() as Omit<Expense, 'id'>)
      }));
      // 包在 ngZone 確保 Angular 畫面即時重繪
      this.ngZone.run(() => this.expensesSubject.next(list));
    });
  }

  addExpense(expense: Omit<Expense, 'id'>) {
    return addDoc(this.colRef, expense);
  }

  updateExpense(id: string, expense: Partial<Expense>) {
    const docRef = doc(this.db, 'hokkaido_2027_expenses', id);
    return updateDoc(docRef, expense);
  }

  deleteExpense(id: string) {
    const docRef = doc(this.db, 'hokkaido_2027_expenses', id);
    return deleteDoc(docRef);
  }
}
