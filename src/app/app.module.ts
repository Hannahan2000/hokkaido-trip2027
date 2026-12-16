import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { RouterModule, Routes } from '@angular/router';
import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { FlightComponent } from './pages/flight/flight.component';
import { HotelComponent } from './pages/hotel/hotel.component';
import { ItineraryComponent } from './pages/itinerary/itinerary.component';
import { ChecklistComponent } from './pages/checklist/checklist.component';
import { MemoComponent } from './pages/memo/memo.component';
// 1. 引入 DragDropModule
import { DragDropModule } from '@angular/cdk/drag-drop';
import { ConfirmModalComponent } from './shared/confirm-modal/confirm-modal.component';
import { LedgerComponent } from './pages/ledger/ledger.component';
import { FormsModule } from '@angular/forms';
import { HomeComponent } from './pages/home/home.component';
import { TranslateComponent } from './pages/translate/translate.component';
import { ShoppingComponent } from './pages/shopping/shopping.component';

@NgModule({
  declarations: [
    AppComponent,
    FlightComponent,
    HotelComponent,
    ItineraryComponent,
    ChecklistComponent,
    MemoComponent,
    ConfirmModalComponent,
    LedgerComponent,
    HomeComponent,
    TranslateComponent,
    ShoppingComponent
  ],
  imports: [
    BrowserModule,
    AppRoutingModule,
    DragDropModule,
    FormsModule
  ],
  providers: [],
  bootstrap: [AppComponent]
})
export class AppModule { }
