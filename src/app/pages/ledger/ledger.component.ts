import { Component, OnInit, OnDestroy, Output, EventEmitter } from '@angular/core';
import { Subscription } from 'rxjs';
import {
  LedgerService,
  Expense,
  CategoryType,
  CurrencyType,
  SplitMode
} from '../../services/ledger.service';

@Component({
  selector: 'app-ledger',
  templateUrl: './ledger.component.html',
  styleUrls: ['./ledger.component.scss']
})
export class LedgerComponent implements OnInit, OnDestroy {
  @Output() close = new EventEmitter<void>();

  members: string[] = ['邱', '王'];

  // 預設匯率（新增時自動帶入，可於表單微調）
  defaultRates: Record<CurrencyType, number> = {
    JPY: 0.215,
    TWD: 1,
  };

  dateOptions = ['行前預約', '03/05', '03/06', '03/07', '03/08', '03/09', '03/10', '03/11', '03/12', '03/13'];

  categories: { key: CategoryType; label: string; icon: string; color: string }[] = [
    { key: 'food', label: '吃的', icon: '🍽️', color: '#38bdf8' },     // 普魯士藍
    { key: 'shopping', label: '購物', icon: '🛍️', color: '#1d5b84' }, // 鋼鐵藍
    { key: 'hotel', label: '住宿', icon: '🏨', color: '#3b82a6' },    // 冰海藍
    { key: 'flight', label: '機票', icon: '✈️', color: '#6ba3be' },   // 霧藍
    { key: 'ticket', label: '門票玩樂', icon: '🎟️', color: '#0f766e' }, // 深松綠藍
    { key: 'other', label: '其他', icon: '📦', color: '#94a3b8' }     // 淺灰藍
  ];

  // 子分頁狀態
  activeTab: 'add' | 'list' | 'settle' | 'chart' = 'list';

  // 身分記憶（存於本機 LocalStorage）
  currentUser: string = '';
  showIdentityModal = false;

  // 遠端帳目清單
  expenses: Expense[] = [];
  private sub?: Subscription;

  // --- 新增 / 編輯表單狀態 ---
  editingId: string | null = null;
  showExtraFields = false;
  form = this.createEmptyForm();

  // --- 明細篩選 ---
  filterCategory: CategoryType | 'all' = 'all';

  // --- 結算展開狀態 ---
  expandedMember: string | null = null;
  copiedToast = false;

  // --- 圖表視角 ---
  chartScope: 'total' | 'personal' = 'total';

  // --- 共用刪除彈窗 ---
  modalConfig = { isOpen: false, title: '', message: '', confirmText: '確定刪除' };
  targetDeleteId: string | null = null;

  constructor(private ledgerService: LedgerService) {}

  ngOnInit() {
    const savedUser = localStorage.getItem('hokkaido_ledger_user');
    if (savedUser && this.members.includes(savedUser)) {
      this.currentUser = savedUser;
    } else {
      this.showIdentityModal = true;
    }
    this.form = this.createEmptyForm();

    this.sub = this.ledgerService.expenses$.subscribe(list => {
      this.expenses = list;
      this.syncPersonalSpentToHome();
    });
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }

  // 選擇「我是誰」
  selectIdentity(name: string) {
    this.currentUser = name;
    this.syncPersonalSpentToHome();
    localStorage.setItem('hokkaido_ledger_user', name);
    this.showIdentityModal = false;
    if (!this.editingId) {
      this.form.payer = name;
    }
  }

  createEmptyForm() {
    const customShares: { [m: string]: number } = {};
    this.members.forEach(m => (customShares[m] = 0));

    return {
      title: '',
      category: 'food' as CategoryType,
      currency: 'JPY' as CurrencyType,
      amount: null as number | null,
      taxRefund: null as number | null,
      fee: null as number | null,
      exchangeRate: this.defaultRates.JPY,
      payer: this.currentUser || this.members[0],
      splitMode: 'equal' as SplitMode,
      customShares,
      date: '03/05',
      note: ''
    };
  }

  onCurrencyChange(curr: CurrencyType) {
    this.form.currency = curr;
    this.form.exchangeRate = this.defaultRates[curr];
  }

  // 不等額分帳：輸入第一位金額時，自動帶出第二位剩餘金額
  onFirstCustomShareChange() {
    if (this.members.length === 2 && this.form.amount) {
      const m0 = this.members[0];
      const m1 = this.members[1];
      const rem = Math.max(0, Number(this.form.amount) - Number(this.form.customShares[m0] || 0));
      this.form.customShares[m1] = Math.round(rem * 100) / 100;
    }
  }

  // 計算單筆實際台幣淨額 = (原金額 - 退稅 + 手續費) * 匯率
  getNetTwd(exp: { amount: number; taxRefund?: number; fee?: number; exchangeRate: number }): number {
    const netOrig = (Number(exp.amount) || 0) - (Number(exp.taxRefund) || 0) + (Number(exp.fee) || 0);
    return Math.round(netOrig * (Number(exp.exchangeRate) || 1));
  }

  // 計算某成員在該筆帳目「實際應負擔」的台幣金額
  getMemberShareTwd(exp: Expense, member: string): number {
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
        // 按原幣佔比，自動依比例攤提退稅與手續費
        return (memberOrig / totalOrig) * netTwd;
      }
      default:
        return 0;
    }
  }

  // 儲存（新增或更新）
  async submitForm() {
    if (!this.form.title.trim() || !this.form.amount || this.form.amount <= 0) return;

    const payload: Omit<Expense, 'id'> = {
      title: this.form.title.trim(),
      category: this.form.category,
      currency: this.form.currency,
      amount: Number(this.form.amount),
      taxRefund: Number(this.form.taxRefund) || 0,
      fee: Number(this.form.fee) || 0,
      exchangeRate: Number(this.form.exchangeRate) || 1,
      payer: this.form.payer,
      splitMode: this.form.splitMode,
      customShares: this.form.splitMode === 'custom' ? { ...this.form.customShares } : {},
      date: this.form.date,
      note: this.form.note.trim(),
      createdAt: this.editingId
        ? (this.expenses.find(e => e.id === this.editingId)?.createdAt || Date.now())
        : Date.now()
    };

    if (this.editingId) {
      await this.ledgerService.updateExpense(this.editingId, payload);
    } else {
      await this.ledgerService.addExpense(payload);
    }

    this.resetForm();
    this.activeTab = 'list';
  }

  editExpense(exp: Expense) {
    this.editingId = exp.id || null;
    const shares: { [m: string]: number } = {};
    this.members.forEach(m => (shares[m] = exp.customShares?.[m] || 0));

    this.form = {
      title: exp.title,
      category: exp.category,
      currency: exp.currency,
      amount: exp.amount,
      taxRefund: exp.taxRefund || null,
      fee: exp.fee || null,
      exchangeRate: exp.exchangeRate,
      payer: exp.payer,
      splitMode: exp.splitMode,
      customShares: shares,
      date: exp.date,
      note: exp.note || ''
    };
    this.showExtraFields = !!(exp.taxRefund || exp.fee);
    this.activeTab = 'add';
  }

  resetForm() {
    this.editingId = null;
    this.showExtraFields = false;
    this.form = this.createEmptyForm();
  }

  // 刪除確認彈窗
  askDelete(exp: Expense, event: Event) {
    event.stopPropagation();
    if (!exp.id) return;
    this.targetDeleteId = exp.id;
    this.modalConfig = {
      isOpen: true,
      title: `確定要刪除「${exp.title}」嗎？`,
      message: '刪除後會同步從遠端移除，無法復原。',
      confirmText: '確定刪除'
    };
  }

  closeModal() {
    this.modalConfig.isOpen = false;
    this.targetDeleteId = null;
  }

  async executeDelete() {
    if (this.targetDeleteId) {
      await this.ledgerService.deleteExpense(this.targetDeleteId);
    }
    this.closeModal();
  }

  // --- 明細頁：篩選與依日期分組 ---
  get groupedExpenses(): { date: string; items: Expense[]; dayTotalTwd: number }[] {
    const filtered = this.filterCategory === 'all'
      ? this.expenses
      : this.expenses.filter(e => e.category === this.filterCategory);

    const map = new Map<string, Expense[]>();
    filtered.forEach(e => {
      const list = map.get(e.date) || [];
      list.push(e);
      map.set(e.date, list);
    });

    return Array.from(map.entries()).map(([date, items]) => ({
      date,
      items,
      dayTotalTwd: items.reduce((sum, i) => sum + this.getNetTwd(i), 0)
    }));
  }

  // --- 結算頁：計算每人的淨額與每一筆影響他的細項（正數＝代墊應收、負數＝需支付） ---
  get memberStats() {
    const sharedExpenses = this.expenses.filter(e => e.splitMode !== 'self');

    return this.members.map(name => {
      const detailItems = sharedExpenses
        .map(exp => {
          const netTwd = this.getNetTwd(exp);
          const shareTwd = this.getMemberShareTwd(exp, name);
          // 自己付錢 ➔ 淨影響為 +(總額 - 自己份)；別人付錢 ➔ 淨影響為 -(自己份)
          const effect = exp.payer === name
            ? Math.round(netTwd - shareTwd)
            : -Math.round(shareTwd);
          return { exp, effect };
        })
        .filter(item => item.effect !== 0);

      const balance = detailItems.reduce((sum, item) => sum + item.effect, 0);

      return {
        name,
        balance,
        detailItems
      };
    });
  }

  get settlementResult(): { from: string; to: string; amount: number } | null {
    const stats = this.memberStats;
    if (stats.length < 2) return null;
    const creditor = stats.find(s => s.balance > 0);
    const debtor = stats.find(s => s.balance < 0);
    if (!creditor || !debtor || Math.abs(creditor.balance) < 1) return null;
    return { from: debtor.name, to: creditor.name, amount: Math.round(creditor.balance) };
  }

  copySettlementText() {
      const lines = ['❄️ 北海道 2027 旅費結算'];
      this.memberStats.forEach(s => {
        const status = s.balance > 0
          ? `應收 +NT$${s.balance.toLocaleString()}`
          : s.balance < 0
            ? `應付 -NT$${Math.abs(s.balance).toLocaleString()}`
            : '已兩清';
        lines.push(`• ${s.name}：${status}`);
      });
      const res = this.settlementResult;
      lines.push(res ? `\n👉 結算結果：${res.from} 應轉帳給 ${res.to} NT$${res.amount.toLocaleString()}` : '\n✅ 目前已兩清！');

      navigator.clipboard.writeText(lines.join('\n')).then(() => {
        this.copiedToast = true;
        setTimeout(() => (this.copiedToast = false), 2000);
      });
    }

  // --- 圖表頁：總計 vs. 個人實際花費 ---
  get chartTotalTwd(): number {
    if (this.chartScope === 'total') {
      return this.expenses.reduce((sum, e) => sum + this.getNetTwd(e), 0);
    }
    const target = this.currentUser || this.members[0];
    return Math.round(this.expenses.reduce((sum, e) => sum + this.getMemberShareTwd(e, target), 0));
  }

  get chartBreakdown() {
    const total = this.chartTotalTwd;
    const target = this.currentUser || this.members[0];

    return this.categories
      .map(cat => {
        const sum = Math.round(
          this.expenses
            .filter(e => e.category === cat.key)
            .reduce((acc, e) => acc + (this.chartScope === 'total' ? this.getNetTwd(e) : this.getMemberShareTwd(e, target)), 0)
        );
        const percent = total > 0 ? Math.round((sum / total) * 1000) / 10 : 0;
        return { ...cat, sum, percent };
      })
      .filter(c => c.sum > 0)
      .sort((a, b) => b.sum - a.sum);
  }

  // 產生純 CSS 圓餅圖 (conic-gradient)
  get pieChartStyle(): string {
    const items = this.chartBreakdown;
    if (items.length === 0) return 'conic-gradient(#e2e8f0 0% 100%)';

    let acc = 0;
    const stops = items.map(item => {
      const start = acc;
      acc += item.percent;
      return `${item.color} ${start}% ${acc}%`;
    });
    return `conic-gradient(${stops.join(', ')})`;
  }

  getCategoryInfo(key: CategoryType) {
    return this.categories.find(c => c.key === key) || this.categories[5];
  }

  getSplitLabel(mode: SplitMode): string {
    const map: Record<SplitMode, string> = {
      equal: '平分',
      advance: '代墊',
      self: '付自己',
      custom: '自訂分帳'
    };
    return map[mode];
  }

  get chartDetailItems() {
    const target = this.currentUser || this.members[0];

    return this.expenses
      .map(e => {
        const totalTwd = Math.round(this.getNetTwd(e));
        const personalTwd = Math.round(this.getMemberShareTwd(e, target));

        return {
          ...e,
          totalTwd,
          displayAmount: this.chartScope === 'total' ? totalTwd : personalTwd
        };
      })
      .filter(item => this.chartScope === 'total' ? true : item.displayAmount > 0);
  }

  syncPersonalSpentToHome(): void {
    const target = this.currentUser || this.members[0];
    const personalTotal = Math.round(
      this.expenses.reduce((acc, e) => acc + this.getMemberShareTwd(e, target), 0)
    );

    localStorage.setItem(
      'hokkaido_ledger_personal_spent',
      JSON.stringify({ user: target, amount: personalTotal })
    );
  }
}
