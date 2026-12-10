import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { CheckoutController } from './checkout/checkout.controller';
import { CheckoutService } from './checkout/checkout.service';
import { ProblemFilter } from './common/problem.filter';
import { PaystackService } from './paystack/paystack.service';

@Module({
  controllers: [CheckoutController],
  providers: [CheckoutService, PaystackService, { provide: APP_FILTER, useClass: ProblemFilter }],
})
export class AppModule {}
