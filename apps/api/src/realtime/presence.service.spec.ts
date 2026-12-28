import { PresenceService } from './presence.service';

describe('PresenceService', () => {
  it('marks a user online while any socket is connected and records last seen on the last disconnect', () => {
    const presence = new PresenceService();
    const seenAt = new Date('2026-12-24T10:00:00.000Z');

    expect(presence.isOnline('u1')).toBe(false);

    presence.connect('u1', 's1');
    presence.connect('u1', 's2');
    expect(presence.isOnline('u1')).toBe(true);

    presence.disconnect('u1', 's1', seenAt);
    expect(presence.isOnline('u1')).toBe(true);

    presence.disconnect('u1', 's2', seenAt);
    expect(presence.isOnline('u1')).toBe(false);
    expect(presence.lastSeenAt('u1')?.toISOString()).toBe(seenAt.toISOString());
  });
});
