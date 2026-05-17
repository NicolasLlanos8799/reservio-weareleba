import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUES, NotificationJob } from '../queue/queue.contracts';

@Injectable()
export class NotificationService {
  constructor(
    @InjectQueue(QUEUES.NOTIFICATIONS) private readonly queue: Queue,
  ) {}

  async enqueue(job: NotificationJob, delayMs = 0): Promise<void> {
    await this.queue.add(job.type, job, { delay: delayMs });
  }
}
