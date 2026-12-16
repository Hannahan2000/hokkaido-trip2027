import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { FlightComponent } from './pages/flight/flight.component';
import { HotelComponent } from './pages/hotel/hotel.component';
import { ItineraryComponent } from './pages/itinerary/itinerary.component';
import { ChecklistComponent } from './pages/checklist/checklist.component';
import { MemoComponent } from './pages/memo/memo.component';
import { LedgerComponent } from './pages/ledger/ledger.component';
import { HomeComponent } from './pages/home/home.component';
import { TranslateComponent } from './pages/translate/translate.component';
import { ShoppingComponent } from './pages/shopping/shopping.component';

const routes: Routes = [
  { path: '', redirectTo: '/home', pathMatch: 'full' },
  { path: 'home', component: HomeComponent },
  { path: 'itinerary', component: ItineraryComponent },
  { path: 'ledger', component: LedgerComponent },
  { path: 'translate', component: TranslateComponent },
  // 以下 5 個放在「其他」抽屜裡
  { path: 'flight', component: FlightComponent },
  { path: 'hotel', component: HotelComponent },
  { path: 'checklist', component: ChecklistComponent },
  { path: 'memo', component: MemoComponent },
  { path: 'shopping', component: ShoppingComponent },
  { path: '**', redirectTo: '/home' }
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { useHash: true })],
  exports: [RouterModule]
})
export class AppRoutingModule { }
