import { Component, OnInit } from '@angular/core';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent implements OnInit {
isSplash = true; // 控制是否為開場狀態
isLedgerOpen = false;

  ngOnInit() {
    // 停留 2.5 秒後，觸發變身成 Header 的收合動畫
    setTimeout(() => {
      this.isSplash = false;
    }, 2500);
  }

  setLedger(open: boolean) {
    this.isLedgerOpen = open;
    const headerColor = open ? '#003153' : '#60a5fa';

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', headerColor);
    }

    document.documentElement.style.backgroundColor = headerColor;
    document.body.style.backgroundColor = headerColor;
  }
}
