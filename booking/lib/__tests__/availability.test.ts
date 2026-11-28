import { describe, expect, it } from 'vitest';
import { computeAvailableSlots, groupSlotsByLocalDay } from '@/lib/availability';
import type { Availability, TimeSlot } from '@/lib/types';

const window = (
  day_of_week: number,
  start_time = '09:00:00',
  end_time = '12:00:00',
): Availability => ({ id: 'hours', provider_id: 'provider', day_of_week, start_time, end_time });

const slot = (start: string, end: string): TimeSlot => ({
  start: new Date(start).toISOString(),
  end: new Date(end).toISOString(),
});

const defaults = {
  durationMin: 30,
  timezone: 'UTC',
  availabilities: [window(1)],
  blackouts: [],
  bookedRanges: [],
  now: new Date('2026-01-05T08:00:00Z'),
  daysAhead: 1,
};

describe('computeAvailableSlots', () => {
  it('uses the default one-hour cutoff, includes equality, and fits the entire service', () => {
    expect(computeAvailableSlots({
      ...defaults,
      durationMin: 60,
      now: new Date('2026-01-05T08:30:00Z'),
    })).toEqual([
      slot('2026-01-05T09:30:00Z', '2026-01-05T10:30:00Z'),
      slot('2026-01-05T10:00:00Z', '2026-01-05T11:00:00Z'),
      slot('2026-01-05T10:30:00Z', '2026-01-05T11:30:00Z'),
      slot('2026-01-05T11:00:00Z', '2026-01-05T12:00:00Z'),
    ]);
  });

  it('rejects partial overlaps with bookings and blackouts but allows adjacent slots', () => {
    expect(computeAvailableSlots({
      ...defaults,
      bookedRanges: [{ start_at: '2026-01-05T09:45:00Z', end_at: '2026-01-05T10:15:00Z' }],
      blackouts: [{
        id: 'blackout', provider_id: 'provider', reason: null,
        start_at: '2026-01-05T11:00:00Z', end_at: '2026-01-05T11:30:00Z',
      }],
    })).toEqual([
      slot('2026-01-05T09:00:00Z', '2026-01-05T09:30:00Z'),
      slot('2026-01-05T10:30:00Z', '2026-01-05T11:00:00Z'),
      slot('2026-01-05T11:30:00Z', '2026-01-05T12:00:00Z'),
    ]);
  });

  it('includes slots ending exactly at the horizon, not slots extending past it', () => {
    expect(computeAvailableSlots({
      ...defaults,
      availabilities: [window(2, '07:00:00', '09:00:00')],
    })).toEqual([
      slot('2026-01-06T07:00:00Z', '2026-01-06T07:30:00Z'),
      slot('2026-01-06T07:30:00Z', '2026-01-06T08:00:00Z'),
    ]);
  });

  it('returns no slots when the service cannot fit or the provider has no hours', () => {
    expect(computeAvailableSlots({ ...defaults, durationMin: 181 })).toEqual([]);
    expect(computeAvailableSlots({ ...defaults, availabilities: [] })).toEqual([]);
  });

  it('sorts disjoint windows and honors custom granularity and cutoff', () => {
    expect(computeAvailableSlots({
      ...defaults,
      now: new Date('2026-01-05T09:00:00Z'),
      durationMin: 15,
      cutoffMin: 15,
      granularityMin: 15,
      availabilities: [window(1, '10:00:00', '10:15:00'), window(1, '09:00:00', '09:30:00')],
    })).toEqual([
      slot('2026-01-05T09:15:00Z', '2026-01-05T09:30:00Z'),
      slot('2026-01-05T10:00:00Z', '2026-01-05T10:15:00Z'),
    ]);
  });

  it.each([
    ['2026-03-01', '14:00:00', '14:30:00'],
    ['2026-03-08', '13:00:00', '13:30:00'],
    ['2026-10-25', '13:00:00', '13:30:00'],
    ['2026-11-01', '14:00:00', '14:30:00'],
  ])('keeps Sunday 9am provider time across DST on %s', (date, utcStart, utcEnd) => {
    expect(computeAvailableSlots({
      ...defaults,
      timezone: 'America/New_York',
      now: new Date(`${date}T00:00:00Z`),
      availabilities: [window(0, '09:00:00', '09:30:00')],
    })).toEqual([slot(`${date}T${utcStart}Z`, `${date}T${utcEnd}Z`)]);
  });

  it('uses the provider weekday even when UTC has advanced to the next day', () => {
    expect(computeAvailableSlots({
      ...defaults,
      timezone: 'America/Los_Angeles',
      now: new Date('2026-01-06T00:00:00Z'),
      availabilities: [window(1, '17:00:00', '17:30:00')],
    })).toEqual([slot('2026-01-06T01:00:00Z', '2026-01-06T01:30:00Z')]);
  });
});

describe('groupSlotsByLocalDay', () => {
  it('groups by provider-local dates rather than UTC dates and sorts dates', () => {
    const later = slot('2026-01-06T08:00:00Z', '2026-01-06T08:30:00Z');
    const earlier = slot('2026-01-06T07:30:00Z', '2026-01-06T08:00:00Z');
    expect(groupSlotsByLocalDay([later, earlier], 'America/Los_Angeles')).toEqual([
      { dateKey: '2026-01-05', slots: [earlier] },
      { dateKey: '2026-01-06', slots: [later] },
    ]);
    expect(groupSlotsByLocalDay([], 'America/Los_Angeles')).toEqual([]);
  });
});
