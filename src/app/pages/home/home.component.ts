import { Component, OnInit, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { LedgerService, Expense } from '../../services/ledger.service';

interface PreviewEvent {
  day: number;
  date: string;      // YYYY-MM-DD
  dateLabel: string; // 03/05 (五)
  time: string;
  title: string;
  routeText: string;
  note: string;
  mapUrl: string;
}

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})
export class HomeComponent implements OnInit, OnDestroy {
  readonly tripStart = new Date('2027-03-05T00:00:00');
  readonly tripEnd = new Date('2027-03-13T23:59:59');
  readonly members: string[] = ['邱', '王'];

  statusBadge = '';
  daysUntil = 0;
  currentDayNumber = 1;
  isTripActive = false;

  // 匯率與個人花費狀態
  jpyRate = 0.215;
  isLoadingRate = false;
  currentUserName = '邱';
  personalSpentTwd = 0;

  private ledgerSub?: Subscription;

  // 預設行程（尚未進過行程頁時的備援）
  upcomingSchedule: PreviewEvent[] = [
    {
      day: 1,
      date: '2027-03-05',
      dateLabel: '03/05 (五)',
      time: '00:40',
      title: '桃園機場第一航廈集合',
      routeText: '桃園機場 ➔ 釜山金海機場 ➔ 新千歲機場',
      note: '最晚抵達時間，準備出發前往釜山快閃與札幌！',
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=桃園國際機場第一航廈'
    }
  ];

  currentPreview: PreviewEvent = this.upcomingSchedule[0];

  constructor(
    private router: Router,
    private ledgerService: LedgerService
  ) {}

  ngOnInit(): void {
    this.loadItinerarySchedule();
    this.calculateTripStatus();
    this.fetchExchangeRate();
    this.subscribePersonalSpent();
  }

  ngOnDestroy(): void {
    this.ledgerSub?.unsubscribe();
  }

  // 直接訂閱 LedgerService，即時計算目前使用者（邱/王）的實際花費
  private subscribePersonalSpent(): void {
    const savedUser = localStorage.getItem('hokkaido_ledger_user');
    this.currentUserName = (savedUser && this.members.includes(savedUser)) ? savedUser : this.members[0];

    this.ledgerSub = this.ledgerService.expenses$.subscribe(expenses => {
      this.personalSpentTwd = Math.round(
        expenses.reduce((acc, exp) => acc + this.getMemberShareTwd(exp, this.currentUserName), 0)
      );
    });
  }

  private getNetTwd(exp: Expense): number {
    const netOrig = (Number(exp.amount) || 0) - (Number(exp.taxRefund) || 0) + (Number(exp.fee) || 0);
    return Math.round(netOrig * (Number(exp.exchangeRate) || 1));
  }

  private getMemberShareTwd(exp: Expense, member: string): number {
    const netTwd = this.getNetTwd(exp);
    const other = this.members.find(m => m !== exp.payer) || this.members[0];

    switch (exp.splitMode) {
      case 'equal':
        return netTwd / this.members.length;
      case 'self':
        return exp.payer === member ? netTwd : 0;
      case 'advance':
        return other === member ? netTwd : 0;
      case 'custom': {
        const totalOrig = Number(exp.amount) || 0;
        if (totalOrig <= 0) return 0;
        const memberOrig = Number(exp.customShares?.[member] || 0);
        return (memberOrig / totalOrig) * netTwd;
      }
      default:
        return 0;
    }
  }

  private loadItinerarySchedule(): void {
    const raw = localStorage.getItem('hokkaido_itinerary_preview');
    if (raw) {
      try {
        const parsed: PreviewEvent[] = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.upcomingSchedule = parsed;
        }
      } catch {
        // 解析失敗時沿用預設值
      }
    }
  }

  private calculateTripStatus(): void {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const start = new Date(2027, 2, 5); // 2027-03-05
    const end = new Date(2027, 2, 13);

    const diffMs = start.getTime() - today.getTime();
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays > 0) {
      this.daysUntil = diffDays;
      this.isTripActive = false;
      this.statusBadge = `倒數 ${diffDays} 天`;
      this.currentDayNumber = 1;
      this.currentPreview = this.upcomingSchedule[0];
    } else if (today <= end) {
      this.isTripActive = true;
      this.currentDayNumber = Math.abs(diffDays) + 1;
      this.statusBadge = `DAY ${this.currentDayNumber} 進行中`;
      const matched = this.upcomingSchedule.find(item => item.day === this.currentDayNumber);
      this.currentPreview = matched || this.upcomingSchedule[0];
    } else {
      this.isTripActive = false;
      this.statusBadge = '旅程圓滿結束';
      this.currentDayNumber = 9;
      this.currentPreview = this.upcomingSchedule[this.upcomingSchedule.length - 1];
    }
  }

  async fetchExchangeRate(): Promise<void> {
    const cached = localStorage.getItem('hokkaido_jpy_rate');
    if (cached) {
      this.jpyRate = parseFloat(cached);
    }

    this.isLoadingRate = true;
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/JPY');
      const data = await res.json();
      if (data?.rates?.TWD) {
        this.jpyRate = data.rates.TWD;
        localStorage.setItem('hokkaido_jpy_rate', String(this.jpyRate));
      }
    } catch {
      // 離線時沿用快取
    } finally {
      this.isLoadingRate = false;
    }
  }

  goTo(path: string, queryParams?: any): void {
    this.router.navigate([path], { queryParams });
  }
}
