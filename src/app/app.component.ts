import { Component, OnInit } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';

export type MoreSubPage = 'flight' | 'hotel' | 'checklist' | 'memo' | 'shopping';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent implements OnInit {
  isSplash = true;
  isMoreOpen = false;
  isLedgerRoute = false;

  // 「其他」底下開啟的子功能滑入狀態
  activeSubPage: MoreSubPage | null = null;
  isSubPageOpen = false;
  private subPageCloseTimer: any = null;

  //監聽路由更新
  isMoreRoute = false;
  private readonly moreRoutes = ['/flight', '/hotel', '/checklist', '/memo', '/shopping'];

  constructor(private router: Router) {
    this.router.events.subscribe(event => {
      if (event instanceof NavigationEnd) {
        const url = event.urlAfterRedirects.split('?')[0];
        this.isLedgerRoute = url === '/ledger';
        this.isMoreRoute = this.moreRoutes.some(r => url.startsWith(r));
        this.isMoreOpen = false;
        this.updateThemeColor(this.isLedgerRoute);
      }
    });
  }

  ngOnInit() {
    setTimeout(() => {
      this.isSplash = false;
    }, 2500);
  }

  // 點底部導覽列「其他」
  toggleMore() {
    if (this.isSubPageOpen) {
      // 若正在某個子功能裡，點「其他」先滑出回到「其他」選單頁
      this.closeSubPage();
      return;
    }
    this.isMoreOpen = !this.isMoreOpen;
    this.updateThemeColor(this.isLedgerRoute && !this.isMoreOpen);
  }

  // 收合「其他」選單頁
  closeMore() {
    this.isMoreOpen = false;
    this.updateThemeColor(this.isLedgerRoute);
  }

  // 從「其他」點開某個功能（滑入）
  openSubPage(page: MoreSubPage) {
    if (this.subPageCloseTimer) {
      clearTimeout(this.subPageCloseTimer);
      this.subPageCloseTimer = null;
    }
    this.activeSubPage = page;
    setTimeout(() => {
      this.isSubPageOpen = true;
    }, 10);
  }

  // 點子功能標題左側按鈕（滑出回到「其他」頁）
  closeSubPage() {
    this.isSubPageOpen = false;
    this.subPageCloseTimer = setTimeout(() => {
      this.activeSubPage = null;
      this.subPageCloseTimer = null;
    }, 350);
  }

  // 切換到其他底部主分頁時，同時收合「其他」與子功能
  closeMoreAll() {
    this.isMoreOpen = false;
    if (this.isSubPageOpen || this.activeSubPage) {
      this.closeSubPage();
    }
  }

  private updateThemeColor(isDark: boolean) {
    const headerColor = isDark ? '#003153' : '#60a5fa';
    const footerColor = '#003153';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', headerColor);
    }
    // 上半部跟著 Header 變色，下半部與超出安全區的底色一律固定與 Footer 同色
    // 注意：不可用 background 簡寫，否則會把 backgroundColor 重置為 transparent 導致 iOS 底部變白
    const splitBg = `linear-gradient(to bottom, ${headerColor} 0%, ${headerColor} 50%, ${footerColor} 50%, ${footerColor} 100%)`;
    document.documentElement.style.backgroundColor = footerColor;
    document.documentElement.style.backgroundImage = splitBg;
    document.body.style.backgroundColor = footerColor;
    document.body.style.backgroundImage = splitBg;
  }
}
