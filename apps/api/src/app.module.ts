import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AdminController } from './admin/admin.controller';
import { CheckoutController } from './checkout/checkout.controller';
import { CheckoutService } from './checkout/checkout.service';
import { ProblemFilter } from './common/problem.filter';
import { DbService } from './db/db.service';
import { OrderStore } from './orders/order-store.service';
import { PaystackService } from './paystack/paystack.service';

@Module({
  controllers: [CheckoutController, AdminController],
  providers: [CheckoutService, PaystackService, DbService, OrderStore, { provide: APP_FILTER, useClass: ProblemFilter }],
})
export class AppModule {}
