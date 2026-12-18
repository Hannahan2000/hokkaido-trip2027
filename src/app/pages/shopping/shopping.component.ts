import { Component, OnInit, OnDestroy, Input, Output, EventEmitter } from '@angular/core';
import { Location } from '@angular/common';
import { Subscription } from 'rxjs';
import {
  ShoppingService,
  ShoppingCategory,
  ShoppingItem
} from '../../services/shopping.service';

@Component({
  selector: 'app-shopping',
  templateUrl: './shopping.component.html',
  styleUrls: ['./shopping.component.scss']
})
export class ShoppingComponent implements OnInit, OnDestroy {
  @Input() showBack = true;
  @Output() close = new EventEmitter<void>();

  // 與帳本同步的人物設定
  members: string[] = ['邱', '王'];
  currentUser: string = '邱';

  // 狀態與分類篩選
  statusFilter: 'all' | 'todo' | 'done' = 'all';
  categoryFilter: ShoppingCategory | 'all' = 'all';

  categories: { key: ShoppingCategory; label: string }[] = [
    { key: 'cosmetics', label: '藥妝' },
    { key: 'souvenir', label: '伴手禮' },
    { key: 'fashion', label: '服飾精品' },
    { key: 'anime', label: '動漫雜貨' },
    { key: 'other', label: '其他' }
  ];

  dayOptions = [
    '未定日期',
    '03/05 (五) D1',
    '03/06 (六) D2',
    '03/07 (日) D3',
    '03/08 (一) D4',
    '03/09 (二) D5',
    '03/10 (三) D6',
    '03/11 (四) D7',
    '03/12 (五) D8',
    '03/13 (六) D9'
  ];

  // 遠端全部購物清單
  items: ShoppingItem[] = [];
  private sub?: Subscription;

// 新增 / 編輯彈窗狀態
  showAddModal = false;
  editingId: string | null = null;
  form = this.createEmptyForm();

  constructor(private shoppingService: ShoppingService, private location: Location) {}

  onBack(): void {
    if (this.close.observers.length > 0) {
      this.close.emit();
    } else {
      this.location.back();
    }
  }

  ngOnInit(): void {
    // 讀取帳本目前選擇的人
    const savedUser = localStorage.getItem('hokkaido_ledger_user');
    if (savedUser && this.members.includes(savedUser)) {
      this.currentUser = savedUser;
    }

    this.sub = this.shoppingService.items$.subscribe(list => {
      this.items = list;
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  // 切換人物（同步寫回 localStorage 與帳本保持一致）
  selectUser(name: string): void {
    this.currentUser = name;
    localStorage.setItem('hokkaido_ledger_user', name);
  }

  private createEmptyForm() {
    return {
      name: '',
      category: 'cosmetics' as ShoppingCategory,
      dayTag: '未定日期',
      area: '',
      note: '',
      mapQuery: ''
    };
  }

  // 只取出目前人物的清單（舊資料沒有 owner 時預設歸在 '邱'）
  get userItems(): ShoppingItem[] {
    return this.items.filter(item => (item.owner || this.members[0]) === this.currentUser);
  }

  get filteredItems(): ShoppingItem[] {
    return this.userItems.filter(item => {
      const matchStatus =
        this.statusFilter === 'all' ||
        (this.statusFilter === 'todo' && !item.done) ||
        (this.statusFilter === 'done' && item.done);

      const matchCategory =
        this.categoryFilter === 'all' || item.category === this.categoryFilter;

      return matchStatus && matchCategory;
    });
  }

  get todoCount(): number {
    return this.userItems.filter(i => !i.done).length;
  }

  get doneCount(): number {
    return this.userItems.filter(i => i.done).length;
  }

  getCategoryLabel(key: ShoppingCategory): string {
    return this.categories.find(c => c.key === key)?.label || '其他';
  }

  async toggleDone(item: ShoppingItem): Promise<void> {
    if (!item.id) return;
    await this.shoppingService.updateItem(item.id, { done: !item.done });
  }

  openAddModal(): void {
    this.editingId = null;
    this.form = this.createEmptyForm();
    this.showAddModal = true;
  }

  openEditModal(item: ShoppingItem): void {
    if (!item.id) return;
    this.editingId = item.id;
    this.form = {
      name: item.name,
      category: item.category,
      dayTag: item.dayTag || '未定日期',
      area: item.area || '',
      note: item.note || '',
      mapQuery: item.mapQuery || ''
    };
    this.showAddModal = true;
  }

  closeAddModal(): void {
    this.showAddModal = false;
    this.editingId = null;
  }

  async addItem(): Promise<void> {
    if (!this.form.name.trim()) return;

    const payload: Omit<ShoppingItem, 'id'> = {
      owner: this.currentUser,
      name: this.form.name.trim(),
      category: this.form.category,
      dayTag: this.form.dayTag,
      area: this.form.area.trim(),
      note: this.form.note.trim(),
      mapQuery: this.form.mapQuery.trim(),
      done: false,
      createdAt: Date.now()
    };

    await this.shoppingService.addItem(payload);
    this.closeAddModal();
  }

async saveItem(): Promise<void> {
    if (!this.form.name.trim()) return;

    const data = {
      name: this.form.name.trim(),
      category: this.form.category,
      dayTag: this.form.dayTag,
      area: this.form.area.trim(),
      note: this.form.note.trim(),
      mapQuery: this.form.mapQuery.trim()
    };

    if (this.editingId) {
      await this.shoppingService.updateItem(this.editingId, data);
    } else {
      await this.shoppingService.addItem({
        ...data,
        owner: this.currentUser,
        done: false,
        createdAt: Date.now()
      });
    }

    this.closeAddModal();
  }

  async deleteItem(id?: string): Promise<void> {
    if (!id) return;
    await this.shoppingService.deleteItem(id);
  }

  getMapUrl(item: ShoppingItem): string {
    const query = item.mapQuery?.trim();
    if (query && (query.startsWith('http://') || query.startsWith('https://'))) {
      return query;
    }
    const keyword = query || `${item.name} ${item.area} 北海道`.trim();
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(keyword)}`;
  }
}
