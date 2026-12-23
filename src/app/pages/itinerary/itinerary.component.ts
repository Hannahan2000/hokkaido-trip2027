import { Component, OnInit, OnDestroy } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { CdkDragDrop, moveItemInArray, transferArrayItem } from '@angular/cdk/drag-drop';
import { Subscription } from 'rxjs';
import { ItineraryService, Activity, DayPlan } from '../../services/itinerary.service';

export { Activity, DayPlan };

@Component({
  selector: 'app-itinerary',
  templateUrl: './itinerary.component.html',
  styleUrls: ['./itinerary.component.scss']
})
export class ItineraryComponent implements OnInit, OnDestroy {
  selectedDayId: number | string = 1;
  days: DayPlan[] = [];
  showResetModal: boolean = false;

  // 排序模式狀態（開啟後才可拖曳排序，且不觸發明細檢視）
  isSortMode = false;

  // 統一控管彈窗的所有狀態與文字
  modalConfig = {
    isOpen: false,
    mode: '', // 'reset' | 'delete'
    title: '',
    message: '',
    confirmText: ''
  };

  // 地圖展開狀態 (方案 1)
  isMapExpanded = false;

  // 編輯面板狀態
  isSheetOpen = false;
  editingAct: Partial<Activity> | null = null;
  editingFromBackup = false;
  isNew = false;
  isClosing = false;
  private touchStartY = 0;
  isSheetAnimating = false;

  private remoteSub?: Subscription;

  constructor(
    private sanitizer: DomSanitizer,
    private itineraryService: ItineraryService
  ) {}

  ngOnInit() {
    this.loadLocalData();

    // 訂閱 Firebase 雲端即時行程同步
    this.remoteSub = this.itineraryService.remoteDays$.subscribe(remoteDays => {
      if (remoteDays === undefined) return; // 尚未收到初次雲端回應

      if (remoteDays === null) {
        // 雲端尚未建立行程資料：將目前預設行程自動上傳初始化
        this.itineraryService.saveDays(this.days).catch(err => {
          console.warn('初始化雲端行程失敗：', err);
        });
      } else {
        // 雲端已有資料：同步更新到畫面與本機快取
        this.days = this.normalizeDays(remoteDays);
        if (!this.days.some(d => d.dayId === this.selectedDayId)) {
          this.selectedDayId = 1;
        }
        localStorage.setItem('hokkaido_itinerary', JSON.stringify(this.days));
      }
    });
  }

  ngOnDestroy() {
    this.remoteSub?.unsubscribe();
  }

  isNumber(val: any): boolean {
    return typeof val === 'number';
  }

  // 切換地圖顯示/收合
  toggleMap() {
    this.isMapExpanded = !this.isMapExpanded;
  }

  // 進入 / 結束排序模式
  enterSortMode() {
    this.isSortMode = true;
  }

  exitSortMode() {
    this.isSortMode = false;
    this.saveData();
  }

  // 取得當前日期的 Google Maps 嵌入網址 (方案 1：上方收合地圖)
  get currentMapEmbedUrl(): SafeResourceUrl {
    const day = this.currentDay;
    if (!day) return this.sanitizer.bypassSecurityTrustResourceUrl('about:blank');

    const firstSpotWithMap = day.activities.find(a => a.mapUrl);
    const query = day.mapQuery || (firstSpotWithMap ? (firstSpotWithMap.location || firstSpotWithMap.title) : day.title);

    const url = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&t=&z=12&ie=UTF8&iwloc=&output=embed`;
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  }

  // 取得當前日期的 Google Maps 多點導航/路線規劃網址 (方案 2：路線導覽)
  get currentGoogleMapsRouteUrl(): string {
    const day = this.currentDay;
    if (!day || !day.activities || day.activities.length === 0) return '';

    const validStops = day.activities
      .filter(a => {
        if (a.mapUrl) return true;
        if (['flight', 'transport', 'taxi'].includes(a.type)) return false;
        const excludeKeywords = ['退房', '休息', '自由活動', '備案', '起飛', '降落', '前往機場'];
        if (excludeKeywords.some(keyword => a.title.includes(keyword))) return false;
        return !!a.location;
      })
      .map(a => a.location ? `${a.location} ${a.title}` : a.title);

    if (validStops.length === 0) return '';
    if (validStops.length === 1) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(validStops[0])}`;
    }

    const origin = encodeURIComponent(validStops[0]);
    const destination = encodeURIComponent(validStops[validStops.length - 1]);
    const waypoints = validStops.slice(1, -1).slice(0, 8).map(s => encodeURIComponent(s)).join('|');

    return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${waypoints ? '&waypoints=' + waypoints : ''}`;
  }

  // 整理資料結構（過濾舊版 E plan / S plan，補齊 backups / areaSummary / mapQuery）
  private normalizeDays(rawDays: DayPlan[]): DayPlan[] {
    const defaultDays = this.generateDefault9Days();
    const filtered = rawDays.filter(d => d.dayId !== 'E plan' && d.dayId !== 'S plan');
    return filtered.map(d => {
      const def = defaultDays.find(x => x.dayId === d.dayId);
      return {
        ...def,
        ...d,
        backups: Array.isArray(d.backups) ? d.backups : (def?.backups || []),
        areaSummary: d.areaSummary || def?.areaSummary,
        mapQuery: d.mapQuery || def?.mapQuery
      };
    });
  }

  // 先從本機快取快速載入（離線也能秒開）
  private loadLocalData() {
    const saved = localStorage.getItem('hokkaido_itinerary');
    const defaultDays = this.generateDefault9Days();
    if (saved) {
      try {
        this.days = this.normalizeDays(JSON.parse(saved));
        if (!this.days.some(d => d.dayId === this.selectedDayId)) {
          this.selectedDayId = 1;
        }
      } catch {
        this.days = defaultDays;
      }
    } else {
      this.days = defaultDays;
    }
    localStorage.setItem('hokkaido_itinerary', JSON.stringify(this.days));
  }

  // 觸發「還原行程」
  resetToDefault() {
    this.modalConfig = {
      isOpen: true,
      mode: 'reset',
      title: '確定要還原成預設行程嗎？',
      message: '這將會清除所有自訂修改與排序，並同步覆蓋雲端行程',
      confirmText: '還原'
    };
  }

  // 觸發「單筆刪除」
  deleteActivity() {
    if (!this.editingAct || !this.currentDay) return;
    this.modalConfig = {
      isOpen: true,
      mode: 'delete',
      title: `確定要刪除「${this.editingAct.title}」嗎？`,
      message: '刪除後將無法復原',
      confirmText: '刪除'
    };
  }

  closeModal() {
    this.modalConfig.isOpen = false;
  }

  executeModalAction() {
    if (this.modalConfig.mode === 'reset') {
      localStorage.removeItem('hokkaido_itinerary');
      this.days = this.generateDefault9Days();
      this.selectedDayId = 1;
      this.isSortMode = false;
      this.saveData();
    } else if (this.modalConfig.mode === 'delete') {
      if (this.editingAct && this.currentDay) {
        if (this.editingFromBackup) {
          this.currentDay.backups = this.currentDay.backups.filter(a => a.id !== this.editingAct!.id);
        } else {
          this.currentDay.activities = this.currentDay.activities.filter(a => a.id !== this.editingAct!.id);
        }
        this.saveData();
        this.closeSheet();
      }
    }
    this.closeModal();
  }

  // 支援主行程內排序、備案區內排序，以及「備案區 ⇄ 主行程」跨區拖曳
  drop(event: CdkDragDrop<Activity[]>) {
    if (!this.currentDay || !this.isSortMode) return;

    if (event.previousContainer === event.container) {
      moveItemInArray(event.container.data, event.previousIndex, event.currentIndex);
    } else {
      transferArrayItem(
        event.previousContainer.data,
        event.container.data,
        event.previousIndex,
        event.currentIndex
      );
    }
    this.saveData();
  }

  // 同步儲存到本機快取 + Firebase 雲端
  saveData() {
    localStorage.setItem('hokkaido_itinerary', JSON.stringify(this.days));
    this.itineraryService.saveDays(this.days).catch(err => {
      console.warn('雲端同步行程失敗（已暫存於本機）：', err);
    });
  }

  get currentDay() {
    return this.days.find(d => d.dayId === this.selectedDayId);
  }

  selectDay(id: number | string) {
    this.selectedDayId = id;
    this.isSortMode = false;
  }

  // --- CRUD 功能 ---

  // 打開面板 (新增)
  addActivity(toBackup: boolean = false) {
    this.isNew = true;
    this.editingFromBackup = toBackup;
    this.editingAct = {
      id: Date.now(),
      time: '10:00',
      title: '',
      type: 'spot',
      location: '',
      note: '',
      transit: '',
      mapUrl: ''
    };
    this.isSheetOpen = true;
    setTimeout(() => {
      this.isSheetAnimating = true;
    }, 10);
  }

  // 打開面板 (編輯/查看細節) - 排序模式中不觸發
  editActivity(act: Activity, fromBackup: boolean = false) {
    if (this.isSortMode) return;
    this.isNew = false;
    this.editingFromBackup = fromBackup;
    this.editingAct = { ...act };
    this.isSheetOpen = true;
    setTimeout(() => {
      this.isSheetAnimating = true;
    }, 10);
  }

  // 儲存行程
  saveActivity() {
    if (!this.editingAct || !this.editingAct.title || !this.currentDay) return;

    const targetList = this.editingFromBackup ? this.currentDay.backups : this.currentDay.activities;

    if (this.isNew) {
      targetList.push(this.editingAct as Activity);
    } else {
      const index = targetList.findIndex(a => a.id === this.editingAct!.id);
      if (index !== -1) {
        targetList[index] = this.editingAct as Activity;
      }
    }

    this.saveData();
    this.closeSheet();
  }

  openEditModal(activity: any): void {
    if (this.isSortMode) return;
    this.editingAct = activity;
    setTimeout(() => {
      this.isSheetAnimating = true;
    }, 10);
  }

  closeSheet(): void {
    this.isSheetAnimating = false;
    setTimeout(() => {
      this.editingAct = null;
    }, 300);
  }

  onTouchStart(event: TouchEvent): void {
    this.touchStartY = event.changedTouches[0].screenY;
  }

  onTouchEnd(event: TouchEvent): void {
    const touchEndY = event.changedTouches[0].screenY;
    const swipeDistance = touchEndY - this.touchStartY;
    if (swipeDistance > 50) {
      this.closeSheet();
    }
  }

  // 自動轉換類別為圖示
  getIcon(type: string) {
    const icons = { flight: '✈️', hotel: '🏨', food: '🍽️', spot: '📍', transport: '🚆', taxi: '🚕' };
    return icons[type as keyof typeof icons] || '🔸';
  }

  // 產生 9 天預設骨架與各天順路備案區（已整合原 E plan、S plan 與 Google 清單備案）
  private generateDefault9Days(): DayPlan[] {
    return [
      {
        dayId: 1, date: '03/05', title: '釜山快閃 ✈️ 抵達札幌',
        areaSummary: '釜山 (西面/田浦) ✈️ 札幌市區 (薄野)',
        mapQuery: '札幌市 中央區',
        activities: [
          { id: 95, time: '00:40', title: '桃園機場第一航廈', type: 'spot', note: '最晚抵達時間', transit: '' },
          { id: 96, time: '02:40', title: '起飛', type: 'flight', note: '起飛時間', transit: '' },
          { id: 98, time: '06:10', title: '釜山金海機場 (PUS)', type: 'flight', note: '看是否能寄放行李', transit: '抵達後，搭車前往 西面站，地鐵約 40 分鐘' },
          { id: 100, time: '08:00', title: '秀英本家豬肉湯飯', location: '西面', type: 'food', note: '推薦加入蝦醬和韭菜提味', transit: '步行', mapUrl: 'https://maps.app.goo.gl/FjqZYNpdVijKxHVF9' },
          { id: 101, time: '09:30', title: 'Olive Young 西面店', location: '西面', type: 'spot', note: '滿15000韓元可直接辦理現場退稅', transit: '步行', mapUrl: 'https://maps.app.goo.gl/gJqkYo1tpTXGVUiU8' },
          { id: 102, time: '11:00', title: 'SCENTICA Busan', location: '田浦', type: 'spot', note: '香水店', transit: '', mapUrl: 'https://maps.app.goo.gl/xUWmeqGK8wbewKBb6' },
          { id: 103, time: '11:20', title: '前往機場', type: 'taxi', transit: '搭車40分鐘，看是否搭計程車' },
          { id: 104, time: '11:50', title: '釜山金海機場 (PUS)', type: 'spot', transit: '' },
          { id: 1041, time: '13:50', title: '起飛', type: 'flight', transit: '起飛時間' },
          { id: 105, time: '16:10', title: '新千歲機場 (CTS)', type: 'spot', transit: '步行至 B1 搭乘 JR' },
          { id: 106, time: '17:00', title: 'JR 快速機場線/公車', type: 'transport', transit: '1.機場快線車程約 45 分鐘/2230日幣 2.公車車程約75分鐘，每15分鐘一班/1500日幣' },
          { id: 107, time: '18:00', title: 'Solaria Nishitetsu hotel', location: '札幌站旁', type: 'hotel', note: '入住飯店，放好行李後出發晚餐逛街', transit: '' },
          { id: 108, time: '19:00', title: '弄頭髮/逛街', type: 'spot', note: '理髮/逛街', mapUrl: '' },
          { id: 109, time: '21:00', title: 'Uokichi', location: '', type: 'food', note: '關東煮', mapUrl: 'https://maps.app.goo.gl/FDcVAQLbM3QnMDMP6' },
        ],
        backups: [
          { id: 1104, time: '18:30', title: '札幌農學校', location: 'JR 札幌站', type: 'spot', note: 'JR 札幌站有店，必買北海道牛奶餅乾', mapUrl: 'https://maps.app.goo.gl/DcEKGxiAM9GyfpvF8' },
          { id: 1009, time: '21:00', title: 'カキ小屋ルンゴカーニバル', location: '札幌薄野', type: 'food', note: '生蠔小屋，適合晚上宵夜備案', mapUrl: 'https://maps.app.goo.gl/LYssVTjjDMWJMxQq5' }
        ]
      },
      {
        dayId: 2, date: '03/06', title: '小樽漫遊(魚市星期日休市注意)',
        areaSummary: '札幌 🚆 小樽運河 ➔ 堺町通 ➔ 朝里海景',
        mapQuery: '小樽運河',
        activities: [
          { id: 201, time: '09:00', title: '搭乘 JR 前往小樽', type: 'transport', note: '去程坐右側看海' },
          { id: 202, time: '10:00', title: '鱗友朝市', type: 'food', note: '早午餐備案：推薦中沖水產活帝王蟹，但需注意過中午可能收攤', mapUrl: 'https://maps.app.goo.gl/5eg9PLHi7W1TAkoa8' },
          { id: 203, time: '11:30', title: '三角市場', type: 'food', note: '早午餐備案：海鮮丼熱門選擇', mapUrl: 'https://maps.app.goo.gl/d2X7ykE2e5cxshe87' },
          { id: 204, time: '13:00', title: '船見坂', type: 'spot', note: '順路步行上坡道遠眺海景', mapUrl: 'https://maps.app.goo.gl/mC6B6J7SKiJKsNXA6' },
          { id: 205, time: '14:00', title: '小樽運河散策', type: 'spot', note: '北海道最具代表性的景點之一', mapUrl: 'https://maps.app.goo.gl/s5HAzsV64KNMdKLx8' },
          { id: 20501, time: '14:00', title: 'MIFFY PORT TOWN 小樽店', type: 'spot', note: '', mapUrl: 'https://maps.app.goo.gl/x7xfs5ahYZ1vpkBq6' },
          { id: 20502, time: '14:00', title: '北菓楼 小樽本館', type: 'spot', note: '', mapUrl: 'https://maps.app.goo.gl/swDMNy1cxDeGvqb99' },
          { id: 20503, time: '14:00', title: '六花亭 小樽運河店', type: 'spot', note: '', mapUrl: 'https://maps.app.goo.gl/WZiLn8VZZeWborN26' },
          { id: 20504, time: '14:00', title: 'LeTAO', type: 'spot', note: '', mapUrl: 'https://maps.app.goo.gl/MWNFYLpPyiEeKDQp7' },
          { id: 20505, time: '14:00', title: 'ポプラファーム小樽店', type: 'spot', note: '哈蜜瓜冰淇淋', mapUrl: 'https://maps.app.goo.gl/vK954knXy69Lg6Af9' },
          { id: 206, time: '15:00', title: '堺町通商店街 / 北一硝子', type: 'spot', note: '推薦 LeTAO 與北菓樓甜點，多數店家傍晚打烊', mapUrl: 'https://maps.app.goo.gl/dRNG8HQEufT7xwGY6' },
          { id: 207, time: '16:00', title: '小樽蒸汽鐘', type: 'spot', note: '每 15 分鐘噴出蒸汽，十字路口對面拍攝能將音樂盒堂完整同框', mapUrl: 'https://maps.app.goo.gl/rh22zkqY5pK1yvkH8' },
          { id: 208, time: '16:30', title: '搭 JR 準備回程 (短暫停留朝里)', type: 'transport', note: '回程記得坐左側看夕陽海景' },
          { id: 209, time: '17:30', title: '朝里站', type: 'spot', note: '絕美的日劇海景車站場景，拍完照搭下一班車回札幌', mapUrl: 'https://maps.app.goo.gl/DCdP6iV4AjPsGswS8' },
          { id: 210, time: '19:00', title: '晚餐：湯咖哩 奧芝商店', location: '時計台店', type: 'food', note: '需現場排隊，時計台分店人潮較少', mapUrl: 'https://maps.app.goo.gl/zzx5RzmxH1rVmcB67' },
        ],
        backups: [
          { id: 1004, time: '19:30', title: '海膽専門店 世壱屋 札幌薄野店', location: '札幌薄野', type: 'food', note: '回札幌後的晚餐備案：五種海膽比較', mapUrl: 'https://maps.app.goo.gl/MESb3TshUkUFETTQ6' }
        ]
      },
      {
        dayId: 3, date: '03/07', title: '札幌市區',
        areaSummary: '圓山公園 (北海道神宮) ➔ 大通公園 ➔ 時計台 ➔ 狸小路',
        mapQuery: '大通公園 札幌',
        activities: [
          { id: 301, time: '09:00', title: 'Tully\'s Coffee', location: '札幌 STV 北2条店', type: 'food', note: '吧台設有充電插座，喝杯皇家奶茶充飽電再出發', mapUrl: 'https://maps.app.goo.gl/uwL8iXAqHAabXM239' },
          { id: 302, time: '10:00', title: '北海道神宮 (Hokkaido Jingu)', location: '圓山公園', type: 'spot', note: '', mapUrl: 'https://maps.app.goo.gl/FTN9kYko8d716xwW6' },
          { id: 304, time: '10:00', title: '圓山公園', location: '圓山公園', type: 'spot', note: '', mapUrl: 'https://maps.app.goo.gl/spyocEfZS1QFNhY58' },
          { id: 305, time: '11:30', title: '貝拉麵 BUKOU', type: 'food', note: '午餐拉麵：醬油/貝湯底拉麵', transit: '', mapUrl: 'https://maps.app.goo.gl/D2Yvt6LGkH1cvJwB8' },
          { id: 306, time: '11:30', title: '支那麵 鋳', type: 'food', note: '午餐拉麵：拉麵', transit: '', mapUrl: 'https://maps.app.goo.gl/h9tgqVMt2g5cxPe28' },
          { id: 307, time: '13:00', title: '北海道大學', type: 'spot', note: '雪景與建築', mapUrl: 'https://maps.app.goo.gl/axNbPW5qrvbwiyqQ7' },
          { id: 308, time: '14:00', title: '札幌諏訪神社', type: 'spot', note: '具有鳥居等傳統元素的神社，另有販售護身符', mapUrl: 'https://maps.app.goo.gl/h4pYwCtFdL1mFEw47' },
          { id: 309, time: '15:00', title: 'Essentia 香氛精油店', type: 'spot', note: '順路逛逛精油與香氣空間', mapUrl: 'https://maps.app.goo.gl/XvKNmE6x2mVDPRYR9' },
          { id: 310, time: '16:00', title: '下午茶：佐藤本店 (芭菲)', type: 'food', note: '逛完來吃超人氣的 Parfait 休息一下，外觀精緻好拍', mapUrl: 'https://maps.app.goo.gl/cX4f4woou82Ykmt27' },
          { id: 311, time: '17:15', title: '札幌電視塔', type: 'spot', note: '吃完甜點散步過來剛好傍晚，望遠鏡能看到遠處的海與纜車', mapUrl: 'https://maps.app.goo.gl/Qeck3XDtxzRJZL9h8' },
          { id: 312, time: '17:45', title: '札幌時計台', type: 'spot', note: '代表性的木造鐘樓，內部設有關於札幌歷史的博物館。', mapUrl: 'https://maps.app.goo.gl/NkXztVuCzcmRzPrr9' },
          { id: 31202, time: '18:00', title: 'Solaria Nishitetsu hotel', type: 'spot', note: '回飯店/取花' },
          { id: 313, time: '19:30', title: '海味 はちきょう 本店', type: 'food', note: '晚餐備案：老闆加鮭魚卵是店裡的 high 場，氣氛非常歡樂', mapUrl: 'https://maps.app.goo.gl/ZjD4eVd5ewpWw2G29' },
          { id: 314, time: '19:30', title: '蟹壽司「蟹鮨加藤」', location: '狸小路店', type: 'food', note: '晚餐備案：位於狸小路免受風雪影響。帝王蟹好吃，店員會協助剝殼。', mapUrl: 'https://maps.app.goo.gl/CZXNM7HRXMjpdYwg8' },
          { id: 316, time: '18:30', title: '氷雪の門 (冰雪之門)', location: '薄野', type: 'food', note: '晚餐備案：全包廂的高級螃蟹套餐，享受和服女將服務的高級感', mapUrl: 'https://maps.app.goo.gl/xxx' },
          { id: 110, time: '22:00', title: 'COCONO SUSUKINO', type: 'spot', note: '國王招牌拍照/可逛，營業到12點', mapUrl: 'https://maps.app.goo.gl/ho3HwnMdi1F6Huu28' },
        ],
        backups: [
          { id: 1201, time: '10:30', title: '神宮茶屋', location: '北海道神宮境內', type: 'food', note: '逛北海道神宮順路必吃！霜淇淋與現烤福レ餅很推', mapUrl: 'https://www.google.com/maps/search/?api=1&query=神宮茶屋+北海道神宮' },
          { id: 1202, time: '11:00', title: '札幌伏見稻荷神社', location: '圓山區', type: 'spot', note: '雪景千本鳥居，與圓山公園／北海道神宮同區域', mapUrl: 'https://www.google.com/maps/search/?api=1&query=札幌伏見稻荷神社' },
          { id: 1007, time: '13:30', title: '北大マルシェCafé&Labo', location: '北海道大學內', type: 'food', note: '使用北大農場牛奶製成的甜點，逛北大時順路', mapUrl: 'https://maps.app.goo.gl/S3EsPCBjrAvXLNpS8' },
          { id: 1203, time: '17:00', title: '北海道廳舊本廳舍 紅磚廳舍', location: '札幌站／Solaria 飯店旁', type: 'spot', note: '經典紅磚歷史建築，就在飯店與時計台附近', mapUrl: 'https://www.google.com/maps/search/?api=1&query=北海道廳舊本廳舍+紅磚廳舍' },
          { id: 1001, time: '15:30', title: 'Mermaid Coffee roasters', location: '大通站附近', type: 'food', note: '店面復古有質感，手沖咖啡極佳', mapUrl: 'https://maps.app.goo.gl/q5uaaZp1bx6e2ptv7' },
          { id: 1005, time: '16:00', title: 'Lumiere et ombre', location: '札幌市區', type: 'food', note: '精緻的高級巧克力甜點店，適合買禮盒或下午茶', mapUrl: 'https://maps.app.goo.gl/y9jA9t4kprNrsVmL9' },
          { id: 1101, time: '16:30', title: 'プロテイン専門店 エゾボリック 札幌大通店', location: '札幌大通', type: 'spot', note: '運動營養補給品商店', mapUrl: 'https://maps.app.goo.gl/XTTy83AwoFB2AtZ37' }
        ]
      },
      {
        dayId: 4, date: '03/08', title: '前往洞爺湖',
        areaSummary: '札幌出發 🚆 洞爺湖畔八景 🏨 湖之栖',
        mapQuery: '洞爺湖',
        activities: [
          { id: 3021, time: '10:00', title: '北海道頓宮', location: '', type: 'spot', note: '如果前一天沒買到梅酒，可以在後續幾天去頓宮看看', mapUrl: 'https://maps.app.goo.gl/9AwJFksKVeVhzb9Y8' },
          { id: 401, time: '10:00', title: '退房', type: 'hotel', note: '從札幌飯店退房，確認行李' },
          { id: 402, time: '10:00', title: '搭乘北斗號特急前往洞爺', type: 'transport' },
          { id: 403, time: '12:00', title: 'Matsumaeya', type: 'food', note: '午餐備案，人氣首推ホタテとじ丼（滑蛋帆立貝丼）、豬排丼以及超值的酒蒸扇貝', mapUrl: 'https://maps.app.goo.gl/VNzHnAqa3VaqEdtk9' },
          { id: 4031, time: '12:00', title: 'レストラン望羊蹄', type: 'food', note: '午餐備案，供應漢堡、炒飯和西式料理的鄉村風餐廳，裝飾新奇獨特，設有露台。', mapUrl: 'https://maps.app.goo.gl/9uZ1G7ToTKvmokhi6' },
          { id: 4032, time: '12:00', title: 'カフェ＆レストラン ザ・トーヤ', type: 'food', note: '午餐備案', mapUrl: 'https://maps.app.goo.gl/JkPFG7Xyr5Jhgy3Y9' },
          { id: 10081, time: '12:00', title: 'Lake Hill Farm', type: 'food', note: '洞爺湖周邊的冰淇淋店，風景超美', mapUrl: 'https://maps.app.goo.gl/xxx' },
          { id: 404, time: '13:00', title: '湖底線路', type: 'spot', note: '水中軌道', mapUrl: 'https://maps.app.goo.gl/v5sPobPyWv3xF4C2A' },
          { id: 405, time: '14:00', title: '洞爺湖八景', type: 'spot', note: '湖畔周邊設有充足的免費停車位供遊客使用。訪客推薦可以一邊泡免費足湯一邊享受愜意時光。', mapUrl: 'https://maps.app.goo.gl/T56eL7j7EYwAFMrk8' },
          { id: 406, time: '15:00', title: '洞爺湖 越後屋', type: 'spot', note: '訪客說店外停著主角摩托車適合拍照。訪客說買短版木刀才能放進大行李箱。', mapUrl: 'https://maps.app.goo.gl/cSpKVxNRZ26Wbdy19' },
          { id: 407, time: '16:00', title: 'The Lake Suite 湖之栖', type: 'hotel', note: '辦理入住，享受絕美溫泉與湖景' },
          { id: 408, time: '18:30', title: '飯店內用晚餐', type: 'food' }
        ],
        backups: []
      },
      {
        dayId: 5, date: '03/09', title: '洞爺湖出發 ➡️ 登別 ➡️ 札幌',
        areaSummary: '洞爺湖 ➔ 登別地獄谷 ➔ 札幌市區大採購',
        mapQuery: '登別地獄谷',
        activities: [
          { id: 500, time: '08:00', title: '飯店內用早餐', location: '', type: 'food', note: '' },
          { id: 501, time: '09:30', title: '--------逛街備案----------搭乘接駁車', type: 'transport', transit: '車程約 1 小時 50 分鐘，直接回市區換取逛街時間' },
          { id: 502, time: '13:00', title: 'Granbell札幌酒店', location: '札幌市區', type: 'hotel', note: '放好行李準備大採購', mapUrl: 'https://maps.app.goo.gl/9YQGxmjyvmZeG9xQA' },
          { id: 503, time: '13:30', title: '午餐：一夜干與海鮮丼 できたて屋', location: '時計台店', type: 'food', note: '白飯可免費續碗一次，推薦淋上高湯做成茶泡飯', mapUrl: 'https://maps.app.goo.gl/r6MbGd7quxXc2YHF9' },
          { id: 504, time: '14:30', title: '狸小路商店街 / 百貨商圈採買', type: 'spot', note: '' },
          { id: 505, time: '19:30', title: '晚餐：涮涮鍋・壽喜燒 禪', location: '山口中央ビル 地下1階', type: 'food', note: '店家很熱門建議提前預約以免久候；店員會親切地幫忙烹煮第一輪肉品。', mapUrl: 'https://maps.app.goo.gl/upagKCwVTMXK5WXdA' },
          { id: 506, time: '10:15', title: '--------登別備案----------搭乘 JR 特急北斗號 (往登別)', type: 'transport', transit: '車程約 40 分鐘' },
          { id: 507, time: '11:00', title: 'JR 登別站', type: 'spot', note: '車站內有大型置物櫃，放好行李後轉乘道南巴士前往溫泉街', transit: '巴士車程約 15 分鐘' },
          { id: 508, time: '11:30', title: '登別地獄谷散策', type: 'spot', note: '沿著木棧道欣賞壯觀的火山地熱與硫磺煙霧景觀' },
          { id: 509, time: '13:00', title: '午餐：登別溫泉街', type: 'food', note: '推薦「溫泉市場」吃海鮮，或品嚐當地特色的閻魔炒麵' },
          { id: 510, time: '14:30', title: '搭乘巴士返回 JR 登別站', type: 'transport', note: '記得取回置物櫃的大行李' },
          { id: 511, time: '15:20', title: '搭乘 JR 特急前往札幌', type: 'transport', transit: '車程約 1 小時 20 分鐘 (可在車上補眠)' },
          { id: 512, time: '17:00', title: '入住 格蘭貝爾札幌酒店', location: '札幌市區', type: 'hotel', transit: '放好行李稍作休息' },
        ],
        backups: [
          { id: 1204, time: '14:30', title: 'BARISTART COFFEE', location: '札幌大通／南1条', type: 'food', note: '超人氣拿鐵咖啡店，可自選北海道不同產地鮮奶', mapUrl: 'https://www.google.com/maps/search/?api=1&query=BARISTART+COFFEE+札幌' },
          { id: 1205, time: '15:30', title: 'スターフルーツ札幌店', location: '二條市場旁', type: 'spot', note: '水果批發商，逛狸小路順路買草莓或水果回飯店吃', mapUrl: 'https://www.google.com/maps/search/?api=1&query=スターフルーツ札幌店' },
          { id: 1002, time: '15:00', title: 'THE BUTTER', location: '札幌市區', type: 'food', note: '咖啡廳，可頌與奶油系糕點評價很好', mapUrl: 'https://maps.app.goo.gl/JvU2cijmK9aDUzdY7' },
          { id: 1008, time: '16:00', title: 'SIROYA', location: '札幌市區', type: 'food', note: '咖啡廳，法吐', mapUrl: 'https://maps.app.goo.gl/wRSbpS4hduarpf2EA' },
          { id: 1003, time: '18:30', title: 'うに丼専門店 凪～nagi～', location: '札幌市區', type: 'food', note: '海膽專賣店，想吃奢華海膽丼首選', mapUrl: 'https://maps.app.goo.gl/wvfzeCdHstFVtJUt6' }
        ]
      },
      {
        dayId: 6, date: '03/10', title: '美瑛/富良野 (雪地自駕)方案',
        areaSummary: '旭川 ➔ 美瑛白金青池 ➔ 聖誕樹 ➔ 上富良野',
        mapQuery: '美瑛 白金青池',
        activities: [
          { id: 601, time: '10:00', title: '男山酒造資料館 / 高砂酒造', type: 'spot', note: '擇一參觀，駕駛請以水或甘酒代步' },
          { id: 602, time: '11:45', title: '旭川拉麵村/旭川當地美食', type: 'food', note: '午餐暖胃，吃飽再進入美瑛山區' },
          { id: 603, time: '13:55', title: '白金青池', type: 'spot', note: '冬季結冰積雪，主要欣賞寧靜的枯木雪景' },
          { id: 604, time: '15:00', title: 'Kita Kouboh (北工房)', type: 'food', note: '自家烘焙咖啡，下午茶休息' },
          { id: 605, time: '16:15', title: '聖誕樹 (Christmas Tree)', type: 'spot', note: '黃昏斜射光最美 ' },
          { id: 606, time: '17:00', title: '上富良野 日之出公園', type: 'spot', note: '【彈性備案】看愛之鐘與雪白盆地。若天色太暗或太累可省略此點掉頭' },
          { id: 607, time: '18:45', title: '返回旭川市區', type: 'transport', note: '夜間雪地視線較差！' },
          { id: 608, time: '19:30', title: '迴轉壽司 トリトン (Toriton)', location: '北8条光星店', type: 'food', note: '迴轉壽司備案1，抽號碼牌後可掃碼用 LINE 查看進度！', mapUrl: 'https://maps.app.goo.gl/XFEa9u5ahKQu9oQK8' },
          { id: 609, time: '19:30', title: 'なごやか亭 白石本通店', location: '白石本通店', type: 'food', note: '迴轉壽司備案2', mapUrl: 'https://maps.app.goo.gl/eqiBsQammfxFWWNu6' },
          { id: 610, time: '19:30', title: '回転寿司 根室花まる ココノススキノ店', location: '薄野', type: 'food', note: '迴轉壽司備案3', mapUrl: 'https://maps.app.goo.gl/4jLJ5x7XyRyieep49' },
        ],
        backups: [
          { id: 1206, time: '18:00', title: 'コーチャンフォー新川通り店', location: '札幌北區新川通', type: 'spot', note: '北海道超大型複合書店（文具、雜貨、咖啡），自駕回札幌順路超好逛', mapUrl: 'https://www.google.com/maps/search/?api=1&query=コーチャンフォー新川通り店' },
          { id: 1102, time: '18:30', title: 'Workman Plus', location: '札幌 Mikaho 店', type: 'spot', note: '平價機能服飾（保暖防風衣物、雪鞋很適合隔天滑雪前補貨）', mapUrl: 'https://maps.app.goo.gl/yQsFm8y1GhDtksdC8' }
        ]
      },
      {
        dayId: 7, date: '03/11', title: '手稻滑雪課程',
        areaSummary: '薄野集合 🚌 手稻滑雪場 🚌 市區和牛壽喜燒',
        mapQuery: '手稻滑雪場',
        activities: [
          { id: 701, time: '07:30', title: 'Lawson', type: 'food', note: '買些輕食與飯糰，準備一整天滑雪的體力', transit: '步行前往集合點' },
          { id: 702, time: '08:00', title: '集合與裝備領取', location: 'Infinity City 薄野店', type: 'spot', note: '完成報到手續，並由工作人員協助領取 Arcteryx 始祖鳥滑雪服及其他滑雪裝備', transit: '搭乘巴士約 1 小時 5 分鐘' },
          { id: 703, time: '10:00', title: '抵達滑雪場與暖身', location: '手稻滑雪場', type: 'spot', note: '由專業教練帶領完成裝備最終調整、分組，並進行基礎暖身與滑雪安全規範講解' },
          { id: 704, time: '12:00', title: '午餐與休息', location: 'Highland/Olympia 餐廳', type: 'food', note: '於餐廳用餐並休息恢復體力' },
          { id: 705, time: '13:00', title: '真實雪道導滑', type: 'spot', note: '進行實際雪道滑行體驗 2 小時，加強滑行穩定度與安全控制能力' },
          { id: 706, time: '15:30', title: '返程', type: 'transport', transit: '搭乘巴士返回市區' },
          { id: 707, time: '19:00', title: '焼き鳥りぶれ', location: '薄野店 (居酒屋)', type: 'food', note: '晚餐備案1 ：好吃居酒屋，記得先預約', mapUrl: 'https://maps.app.goo.gl/pcwYXsKGmYJhTD7o6' },
          { id: 708, time: '19:00', title: 'やきとり おでん 然', location: '薄野店 (居酒屋)', type: 'food', note: '晚餐備案2 ：居酒屋', mapUrl: 'https://maps.app.goo.gl/mrAst6q7ArhbDSKE8' },
        ],
        backups: [
          { id: 1207, time: '20:30', title: 'Ralse Mart', location: '札幌市區', type: 'spot', note: '北海道在地連鎖超市，滑完雪回市區採買零食飲料宵夜', mapUrl: 'https://www.google.com/maps/search/?api=1&query=Ralse+Mart+札幌' }
        ]
      },
      {
        dayId: 8, date: '03/12', title: '市區逛街採買or滑雪',
        areaSummary: '薄野 (Donguri) ➔ 札幌啤酒博物館/滑雪',
        mapQuery: '札幌啤酒博物館',
        activities: [
          { id: 801, time: '08:00', title: '滑雪或自由活動', type: 'spot', note: '若決定連滑兩天雪，這天就直接上雪場！若留在市區則走以下行程' },
          { id: 802, time: '10:00', title: 'Donguri 麵包店', location: 'Cocono Susukino 店', type: 'food', note: '早餐/點心，推薦必嚐起司玉米麵包、竹輪麵包，炸雞也很推薦' },
          { id: 803, time: '11:30', title: '午餐待安排', location: '', type: 'food', note: '', mapUrl: '' },
          { id: 804, time: '13:00', title: 'Natural Island', type: 'spot', note: '可去買北海道在地植萃保養品牌 Natural Island，或去東急百貨買 UNIQLO' },
          { id: 807, time: '13:00', title: '札幌啤酒博物館', type: 'spot', note: '可前往參觀/喝手沖啤酒' },
          { id: 805, time: '13:00', title: 'Ario 札幌 ', location: '啤酒博物館旁', type: 'spot', note: '旁邊就是大型購物中心 Ario', mapUrl: '' },
          { id: 806, time: '14:30', title: 'Sorriso dell Orso', location: '義式雪糕店', type: 'food', note: '可以先試吃再挑選喜歡的口味，推薦品嚐香濃的焙茶口味' },
          { id: 808, time: '21:00', title: '海鮮炉端と焼鳥 しのぶれ すすきの店', location: '', type: 'food', note: '晚餐備案1，爐端燒居酒屋', mapUrl: 'https://maps.app.goo.gl/jk9bv7kDthndTPhi9' },
          { id: 809, time: '21:00', title: '炉ばた焼 ウタリ', location: '', type: 'food', note: '晚餐備案2，爐端燒居酒屋', mapUrl: 'https://maps.app.goo.gl/WftWQmq36M4yMKTv5' },
        ],
        backups: [
          { id: 1208, time: '11:30', title: '魚屋の台所 (Sakanaya no Daidokoro)', location: '二條市場', type: 'food', note: '人氣海鮮丼／海膽丼餐廳，剛好可當這天午餐備案', mapUrl: 'https://www.google.com/maps/search/?api=1&query=魚屋の台所+札幌+二條市場' },
          { id: 1006, time: '15:00', title: 'Smooch cafe', location: '札幌市區', type: 'food', note: '悠閒舒適的咖啡廳，逛街累了可休息', mapUrl: 'https://maps.app.goo.gl/zaD2s47n5AN6C5sM8' },
          { id: 1103, time: '14:00', title: '(株)ナチュラルアイランド (Natural Island)', location: '札幌市區', type: 'spot', note: '北海道在地天然植萃保養品牌，護手霜與精油很推', mapUrl: 'https://maps.app.goo.gl/45EJ6tYeHurU8MGy7' }
        ]
      },
      {
        dayId: 9, date: '03/13', title: '市區回程',
        areaSummary: '札幌市區最後採買 🚆 新千歲機場CTS ✈️ 返家',
        mapQuery: '新千歲機場 CTS',
        activities: [
          { id: 901, time: '09:00', title: '狸小路', type: 'spot', note: '狸小路或札幌車站，補採買' },
          { id: 902, time: '11:00', title: '退房', type: 'transport', note: '前往新千歲機場' },
          { id: 903, time: '13:00', title: '午餐：機場國內線美食', type: 'food', note: '推薦「えびそば一幻」蝦味拉麵，或是「豚丼名人」' },
          { id: 904, time: '14:00', title: '機場甜點：Kinotoya / 札幌農學校', location: '國內線 2F', type: 'food', note: 'Kinotoya 極立體霜淇淋與半熟起司塔必吃！札幌農學校的現烤蘋果派也大推' },
          { id: 905, time: '15:10', title: '新千歲機場 (CTS)', type: 'spot', transit: '最晚抵達時間' },
          { id: 906, time: '17:10', title: '起飛', type: 'flight' },
          { id: 907, time: '19:55', title: '釜山金海機場 (PUS)', type: 'spot', note: '馬上轉機' },
          { id: 908, time: '21:50', title: '起飛', type: 'flight', transit: '' },
          { id: 909, time: '23:40', title: '桃園機場第一航廈', type: 'flight', transit: '降落' },
        ],
        backups: [
          { id: 1209, time: '10:00', title: 'Hokkaido Shikisaikan NO 1. Store (北海道四季彩館)', location: 'JR 札幌站', type: 'spot', note: '紀念品伴手禮商店，搭車去機場前一站買齊', mapUrl: 'https://www.google.com/maps/search/?api=1&query=Hokkaido+Shikisaikan+NO+1.+Store+札幌' },
          { id: 1210, time: '10:15', title: 'Lupicia', location: '札幌站／大通', type: 'spot', note: '人氣茶葉專賣店，北海道限定風味茶很適合當伴手禮', mapUrl: 'https://www.google.com/maps/search/?api=1&query=Lupicia+札幌' }
        ]
      }
    ];
  }
}
