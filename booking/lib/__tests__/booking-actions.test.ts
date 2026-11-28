import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBooking } from '@/lib/booking-actions';

const mocks = vi.hoisted(() => ({
  requireAuthenticatedSession: vi.fn(),
  createYarahServerClient: vi.fn(),
  revalidatePath: vi.fn(),
  from: vi.fn(),
  serviceIdFilter: vi.fn(),
  serviceMaybeSingle: vi.fn(),
  bookingInsert: vi.fn(),
  bookingInsertMaybeSingle: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/lib/auth-session', () => ({
  requireAuthenticatedSession: mocks.requireAuthenticatedSession,
}));
vi.mock('@/lib/yarah', () => ({ createYarahServerClient: mocks.createYarahServerClient }));

const session = {
  accessToken: 'viewer-access-token',
  viewer: { id: 'authenticated-customer' },
};

const service = {
  id: 'service-from-database',
  provider_id: 'provider-from-database',
  price_cents: 8750,
  duration_min: 45,
  is_active: true,
};

const input = {
  serviceId: 'requested-service',
  startAt: '2026-12-03T10:00:00.000Z',
  endAt: '2026-12-03T10:45:00.000Z',
  notes: '  Please call on arrival.  ',
};

describe('createBooking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuthenticatedSession.mockResolvedValue(session);
    mocks.serviceMaybeSingle.mockResolvedValue({ data: service, error: null });
    mocks.bookingInsertMaybeSingle.mockResolvedValue({ data: { id: 'booking-123' }, error: null });
    mocks.bookingInsert.mockReturnValue({
      select: vi.fn(() => ({ maybeSingle: mocks.bookingInsertMaybeSingle })),
    });
    mocks.from.mockImplementation((table: string) => {
      if (table === 'services') {
        return {
          select: vi.fn(() => ({
            eq: mocks.serviceIdFilter.mockReturnValue({
              maybeSingle: mocks.serviceMaybeSingle,
            }),
          })),
        };
      }
      if (table !== 'bookings') throw new Error(`Unexpected table: ${table}`);
      return { insert: mocks.bookingInsert };
    });
    mocks.createYarahServerClient.mockReturnValue({ database: { from: mocks.from } });
  });

  it('does not query or mutate data when authentication fails', async () => {
    mocks.requireAuthenticatedSession.mockRejectedValue(new Error('redirect'));

    await expect(createBooking(input)).rejects.toThrow('redirect');

    expect(mocks.createYarahServerClient).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.bookingInsert).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ['missing service', { data: null, error: null }, 'Service not found.'],
    ['service lookup error', { data: null, error: { message: 'database unavailable' } }, 'Service not found.'],
    [
      'inactive service',
      { data: { ...service, is_active: false }, error: null },
      'This service is no longer accepting bookings.',
    ],
  ])('does not write or revalidate for a %s', async (_case, result, error) => {
    mocks.serviceMaybeSingle.mockResolvedValue(result);

    await expect(createBooking(input)).resolves.toEqual({ success: false, error });

    expect(mocks.bookingInsert).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('uses the authenticated token and server-side customer, provider, and price', async () => {
    await expect(createBooking(input)).resolves.toEqual({
      success: true,
      bookingId: 'booking-123',
    });

    expect(mocks.createYarahServerClient).toHaveBeenCalledWith({
      accessToken: session.accessToken,
    });
    expect(mocks.from.mock.calls).toEqual([['services'], ['bookings']]);
    expect(mocks.serviceIdFilter).toHaveBeenCalledWith('id', input.serviceId);
    expect(mocks.bookingInsert).toHaveBeenCalledWith([
      {
        service_id: service.id,
        provider_id: service.provider_id,
        customer_id: session.viewer.id,
        start_at: input.startAt,
        end_at: input.endAt,
        status: 'pending',
        customer_notes: 'Please call on arrival.',
        total_cents: service.price_cents,
      },
    ]);
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ['/account/bookings'],
      ['/dashboard/bookings'],
    ]);
  });

  it('returns the slot-conflict message without revalidating', async () => {
    mocks.bookingInsertMaybeSingle.mockResolvedValue({
      data: null,
      error: { message: 'violates bookings_provider_slot_unique constraint' },
    });

    await expect(createBooking(input)).resolves.toEqual({
      success: false,
      error: 'That time was just taken by another customer. Pick another slot.',
    });

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('returns other write errors without revalidating', async () => {
    mocks.bookingInsertMaybeSingle.mockResolvedValue({
      data: null,
      error: { message: 'write failed' },
    });

    await expect(createBooking(input)).resolves.toEqual({
      success: false,
      error: 'write failed',
    });

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('returns the fallback error when no row is inserted and no error is returned', async () => {
    mocks.bookingInsertMaybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(createBooking(input)).resolves.toEqual({
      success: false,
      error: 'Booking failed.',
    });

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
