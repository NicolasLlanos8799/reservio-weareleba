import { Module } from '@nestjs/common';
import { WidgetController } from './widget.controller';
import { BookingModule } from '../booking/booking.module';
import { AvailabilityModule } from '../availability/availability.module';
import { ServiceModule } from '../service/service.module';
import { StaffModule } from '../staff/staff.module';

@Module({
  imports: [BookingModule, AvailabilityModule, ServiceModule, StaffModule],
  controllers: [WidgetController],
})
export class WidgetModule {}
