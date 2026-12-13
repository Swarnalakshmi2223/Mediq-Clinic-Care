import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  mongoConnected: true,
  emit: vi.fn(),
  findOne: vi.fn(),
  create: vi.fn(),
}));

vi.mock('../config/mongo', () => ({
  isMongoConnected: () => mocks.mongoConnected,
}));

vi.mock('../models/mongo', () => ({
  NotificationRecord: {
    findOne: mocks.findOne,
    create: mocks.create,
  },
}));

vi.mock('../serverAccessor', () => ({
  getIO: () => ({ to: () => ({ emit: mocks.emit }) }),
}));

vi.mock('../config/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
}));

import { dispatchNotification } from '../services/notification.service';

describe('notification delivery', () => {
  beforeEach(() => {
    mocks.mongoConnected = true;
    mocks.emit.mockReset();
    mocks.findOne.mockReset();
    mocks.create.mockReset();
    mocks.findOne.mockResolvedValue(null);
    mocks.create.mockResolvedValue({
      _id: 'notification_1',
      createdAt: new Date('2026-12-13T04:00:00.000Z'),
    });
  });

  it('persists first and emits the persisted notification id', async () => {
    const result = await dispatchNotification({
      userId: 'user_1',
      role: 'PATIENT',
      category: 'QUEUE',
      title: 'Queue updated',
      body: 'You are next.',
      dedupeKey: 'queue_1',
    });

    expect(result).toEqual({ persisted: true, socketEmitted: true });
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.emit).toHaveBeenCalledWith(
      'notification:new',
      expect.objectContaining({ id: 'notification_1', title: 'Queue updated' })
    );
  });

  it('does not emit a duplicate notification when the dedupe key already exists', async () => {
    mocks.findOne.mockResolvedValue({ _id: 'existing_notification' });

    const result = await dispatchNotification({
      userId: 'user_1',
      role: 'PATIENT',
      category: 'QUEUE',
      title: 'Queue updated',
      body: 'You are next.',
      dedupeKey: 'queue_1',
    });

    expect(result).toEqual({ persisted: false, socketEmitted: false });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.emit).not.toHaveBeenCalled();
  });

  it('still emits a live event when MongoDB is unavailable', async () => {
    mocks.mongoConnected = false;

    const result = await dispatchNotification({
      userId: 'user_1',
      role: 'PATIENT',
      category: 'SYSTEM',
      title: 'Live update',
      body: 'The clinic sent a live update.',
    });

    expect(result).toEqual({ persisted: false, socketEmitted: true });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.emit).toHaveBeenCalledWith(
      'notification:new',
      expect.objectContaining({ title: 'Live update' })
    );
  });
});
