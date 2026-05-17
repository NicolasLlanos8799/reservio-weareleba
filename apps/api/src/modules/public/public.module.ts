import { Module } from '@nestjs/common';
import { PublicController } from './public.controller';
import { BookingModule } from '../booking/booking.module';
import { AvailabilityModule } from '../availability/availability.module';

@Module({
  imports: [BookingModule, AvailabilityModule],
  controllers: [PublicController],
})
export class PublicModule {}
