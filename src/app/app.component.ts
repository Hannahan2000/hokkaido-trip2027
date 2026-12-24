import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';

export type MoreSubPage = 'flight' | 'hotel' | 'checklist' | 'memo' | 'shopping';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent implements OnInit {
  @ViewChild('mainScroll') mainScroll?: ElementRef<HTMLElement>;
  @ViewChild('subPageScroll') subPageScroll?: ElementRef<HTMLElement>;

  // 開場動畫狀態（暫時註解測試用）
  // isSplash = true;
  // showSplash = true;
  isMoreOpen = false;
  showScrollTop = false;

  // 「其他」底下開啟的子功能滑入狀態
  activeSubPage: MoreSubPage | null = null;
  isSubPageOpen = false;
  private subPageCloseTimer: any = null;

  // 監聽路由更新
  isMoreRoute = false;
  private readonly moreRoutes = ['/flight', '/hotel', '/checklist', '/memo', '/shopping'];

  constructor(private router: Router) {
    this.router.events.subscribe(event => {
      if (event instanceof NavigationEnd) {
        const url = event.urlAfterRedirects.split('?')[0];
        this.isMoreRoute = this.moreRoutes.some(r => url.startsWith(r));
        this.closeMoreAll();
        if (this.mainScroll?.nativeElement) {
          this.mainScroll.nativeElement.scrollTop = 0;
        }
        this.updateThemeColor();
      }
    });
  }

  ngOnInit() {
    this.updateThemeColor();
    // 開場動畫計時器（暫時註解測試用）
    // setTimeout(() => {
    //   this.isSplash = false;
    //   setTimeout(() => {
    //     this.showSplash = false;
    //     this.updateThemeColor();
    //   }, 750);
    // }, 500);
  }

  // 共用：監聽主頁與「其他」子功能頁滾動，決定是否顯示 TOP 按鈕
  onScroll(event: Event) {
    const el = event.target as HTMLElement;
    this.showScrollTop = (el?.scrollTop || 0) > 220;
  }

  // 共用：平滑滾動回最上方
  scrollToTop() {
    const target = this.isSubPageOpen
      ? this.subPageScroll?.nativeElement
      : this.mainScroll?.nativeElement;
    if (target) {
      target.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  // 點底部導覽列「其他」
  toggleMore() {
    if (this.isSubPageOpen) {
      this.isMoreOpen = true;
      this.closeSubPage();
      return;
    }
    this.isMoreOpen = !this.isMoreOpen;
    this.showScrollTop = false;
  }

  // 收合「其他」選單頁
  closeMore() {
    this.isMoreOpen = false;
    this.showScrollTop = false;
  }

  // 從「其他」點開某個功能（滑入）
  openSubPage(page: MoreSubPage) {
    if (this.subPageCloseTimer) {
      clearTimeout(this.subPageCloseTimer);
      this.subPageCloseTimer = null;
    }
    this.isMoreOpen = true;
    this.activeSubPage = page;
    this.showScrollTop = false;
    if (this.subPageScroll?.nativeElement) {
      this.subPageScroll.nativeElement.scrollTop = 0;
    }
    setTimeout(() => {
      this.isSubPageOpen = true;
    }, 10);
  }

  // 點子功能標題左側按鈕（滑出回到「其他」頁）
  closeSubPage() {
    this.isSubPageOpen = false;
    this.showScrollTop = false;
    this.subPageCloseTimer = setTimeout(() => {
      this.activeSubPage = null;
      this.subPageCloseTimer = null;
    }, 350);
  }

  // 切換到其他底部主分頁時，同時收合「其他」與子功能
  closeMoreAll() {
    this.isMoreOpen = false;
    this.showScrollTop = false;
    if (this.isSubPageOpen || this.activeSubPage) {
      this.closeSubPage();
    }
  }

  private updateThemeColor() {
    const topColor = '#ffffff';
    const pageColor = '#f8fafc';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      // 先輕微切換再設回純白，強制 iOS Safari / PWA 重新套用白色狀態列
      metaTheme.setAttribute('content', '#fefefe');
      requestAnimationFrame(() => {
        metaTheme.setAttribute('content', topColor);
      });
    }
    const splitBg = `linear-gradient(to bottom, ${topColor} 0%, ${topColor} 20%, ${pageColor} 20%, ${pageColor} 100%)`;
    document.documentElement.style.backgroundColor = topColor;
    document.documentElement.style.backgroundImage = splitBg;
    document.body.style.backgroundColor = topColor;
    document.body.style.backgroundImage = splitBg;
  }
}
