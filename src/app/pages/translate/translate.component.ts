import { Component, OnDestroy, AfterViewInit, ElementRef, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

interface PhraseItem {
  category: 'food' | 'shopping' | 'hotel' | 'transport' | 'ski' | 'emergency';
  zh: string;
  ja: string;
  romaji?: string;
}

@Component({
  selector: 'app-translate',
  templateUrl: './translate.component.html',
  styleUrls: ['./translate.component.scss']
})
export class TranslateComponent implements OnDestroy, AfterViewInit {
  @ViewChild('phraseSearch') phraseSearch?: ElementRef<HTMLDivElement>;

  // --- 即時中翻日 ---
  inputText = '';
  translatedText = '';
  isTranslating = false;
  translateError = '';
  private debounceTimer: any;

  // --- 常用句篩選 ---
  searchQuery = '';
  selectedCategory: string = 'all';

  categories = [
    { key: 'all', label: '全部' },
    { key: 'food', label: '點餐' },
    { key: 'shopping', label: '購物退稅' },
    { key: 'hotel', label: '住宿' },
    { key: 'transport', label: '交通' },
    { key: 'ski', label: '滑雪' },
    { key: 'emergency', label: '緊急' }
  ];

  // --- 全螢幕放大檢視 ---
  zoomItem: { zh: string; ja: string } | null = null;
  copiedToast = false;

  phrases: PhraseItem[] = [
    // 點餐
    { category: 'food', zh: '請問有兩位的位置嗎？', ja: '2名ですが、席は空いていますか？' },
    { category: 'food', zh: '請問有中文菜單嗎？', ja: '中国語のメニューはありますか？' },
    { category: 'food', zh: '我不吃牛肉，請問這道菜有含牛肉嗎？', ja: '牛肉は食べられません。この料理に牛肉は入っていますか？' },
    { category: 'food', zh: '請不要加蔥。', ja: 'ネギ抜きでお願いします。' },
    { category: 'food', zh: '飲料請去冰。', ja: '氷なしでお願いします。' },
    { category: 'food', zh: '請給我這個（指菜單）。', ja: 'これをください。' },
    { category: 'food', zh: '不好意思，我要結帳。', ja: 'すみません、お会計をお願いします。' },
    { category: 'food', zh: '請問可以刷卡嗎？', ja: 'クレジットカードは使えますか？' },
    { category: 'food', zh: '可以分開結帳嗎？', ja: '別々にお会計できますか？' },

    // 購物退稅
    { category: 'shopping', zh: '請問這裡可以退稅嗎？', ja: 'ここで免税はできますか？' },
    { category: 'shopping', zh: '請問這個有新的嗎？', ja: 'これの新しいものはありますか？' },
    { category: 'shopping', zh: '請問可以試穿嗎？', ja: '試着してもいいですか？' },
    { category: 'shopping', zh: '需要一個塑膠袋。', ja: 'レジ袋を1枚お願いします。' },
    { category: 'shopping', zh: '不用袋子，謝謝。', ja: '袋は大丈夫です、ありがとうございます。' },
    { category: 'shopping', zh: '請問有其他尺寸嗎？', ja: '他のサイズはありますか？' },

    // 住宿
    { category: 'hotel', zh: '我要辦理入住（Check-in）。', ja: 'チェックインをお願いします。' },
    { category: 'hotel', zh: '我要辦理退房（Check-out）。', ja: 'チェックアウトをお願いします。' },
    { category: 'hotel', zh: '請問可以先寄放行李嗎？', ja: 'チェックイン前に荷物を預かってもらえますか？' },
    { category: 'hotel', zh: '退房後可以暫時寄放行李嗎？', ja: 'チェックアウト後に荷物を預かってもらえますか？' },
    { category: 'hotel', zh: '請問早餐是在哪裡吃、幾點開始？', ja: '朝食はどこで、何時からですか？' },
    { category: 'hotel', zh: '請問飯店的 Wi-Fi 密碼是多少？', ja: 'Wi-Fiのパスワードを教えてください。' },

    // 交通
    { category: 'transport', zh: '請問廁所在哪裡？', ja: 'トイレはどこですか？' },
    { category: 'transport', zh: '請問往這裡的月台怎麼走？', ja: 'この方面のホームはどこですか？' },
    { category: 'transport', zh: '請問這班車有到札幌站嗎？', ja: 'この電車は札幌駅に行きますか？' },
    { category: 'transport', zh: '請問寄物櫃在哪裡？', ja: 'コインロッカーはどこですか？' },
    { category: 'transport', zh: '請載我到這個地址。', ja: 'この住所までお願いします。' },

    // 滑雪
    { category: 'ski', zh: '請問租借雪具的地方在哪裡？', ja: 'スキー用品のレンタルはどこですか？' },
    { category: 'ski', zh: '我要租借雙板（Ski）裝備。', ja: 'スキーセットをレンタルしたいです。' },
    { category: 'ski', zh: '我要租借單板（Snowboard）裝備。', ja: 'スノーボードセットをレンタルしたいです。' },
    { category: 'ski', zh: '這雙雪鞋有點緊，可以換大一號嗎？', ja: 'このブーツは少しきついです。もう一つ大きいサイズに変えられますか？' },
    { category: 'ski', zh: '請問纜車票要在哪裡兌換？', ja: 'リフト券はどこで引き換えられますか？' },

    // 緊急
    { category: 'emergency', zh: '請幫幫我！', ja: '助けてください！' },
    { category: 'emergency', zh: '我的護照不見了。', ja: 'パスポートをなくしました。' },
    { category: 'emergency', zh: '我身體不舒服，請問附近有醫院嗎？', ja: '気分が悪いです。近くに病院はありますか？' }
  ];

  constructor(private route: ActivatedRoute) {}

  ngAfterViewInit(): void {
    if (this.route.snapshot.queryParams['focus'] === 'phrases') {
      setTimeout(() => {
        this.phraseSearch?.nativeElement.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });
      }, 100);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.debounceTimer);
  }

  get filteredPhrases(): PhraseItem[] {
    const q = this.searchQuery.trim().toLowerCase();
    return this.phrases.filter(item => {
      const matchCat = this.selectedCategory === 'all' || item.category === this.selectedCategory;
      const matchText = !q || item.zh.toLowerCase().includes(q) || item.ja.toLowerCase().includes(q);
      return matchCat && matchText;
    });
  }

  onInputChange(): void {
    clearTimeout(this.debounceTimer);
    this.translateError = '';

    const text = this.inputText.trim();
    if (!text) {
      this.translatedText = '';
      this.isTranslating = false;
      return;
    }

    this.debounceTimer = setTimeout(() => {
      this.translateNow();
    }, 600);
  }

  async translateNow(): Promise<void> {
    const text = this.inputText.trim();
    if (!text) return;

    this.isTranslating = true;
    this.translateError = '';

    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=zh-TW|ja`;
      const res = await fetch(url);
      const data = await res.json();

      if (data?.responseData?.translatedText) {
        this.translatedText = data.responseData.translatedText;
      } else {
        this.translateError = '翻譯暫時無法使用，請稍後再試';
      }
    } catch {
      this.translateError = '目前無網路連線，請使用下方離線常用句';
    } finally {
      this.isTranslating = false;
    }
  }

  clearInput(): void {
    this.inputText = '';
    this.translatedText = '';
    this.translateError = '';
  }

  openZoom(zh: string, ja: string): void {
    if (!ja) return;
    this.zoomItem = { zh, ja };
  }

  closeZoom(): void {
    this.zoomItem = null;
  }

  // 日文語音朗讀
  speakJapanese(text: string, event?: Event): void {
    event?.stopPropagation();
    if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  }

  copyText(text: string, event?: Event): void {
    event?.stopPropagation();
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      this.copiedToast = true;
      setTimeout(() => (this.copiedToast = false), 1600);
    });
  }
}
