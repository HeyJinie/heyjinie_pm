import { TicketAccessService } from './ticket-access.service';

describe('TicketAccessService.findTicket', () => {
  it('normalizes ticket keys before lookup', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const service = new TicketAccessService({ ticket: { findFirst } } as never, {} as never);
    await service.findTicket('org', 'hey-101');
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ key: 'HEY-101' }),
      }),
    );
  });
});
