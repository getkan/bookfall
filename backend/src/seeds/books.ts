export interface SeedBook {
  user_id: string | null;
  title: string;
  author: string;
  started_at: string;
  finished_at: string | null;
  rating: number | null;
  review: string | null;
}

// Covers completed and in-progress books, overlapping spans, same-day
// start/finish and dense same-day starts.
export const stagingBooks: SeedBook[] = [
  {
    user_id: null, title: "A Long Reading", author: "Example Author",
    started_at: "2026-01-01T12:00:00Z", finished_at: "2026-04-01T12:00:00Z",
    rating: 5, review: "A thoughtful read.",
  },
  {
    user_id: "future-reader", title: "Still Reading", author: "Another Author",
    started_at: "2026-01-02T23:30:00Z", finished_at: null, rating: null, review: null,
  },
  {
    user_id: null, title: "One Day", author: "Example Author",
    started_at: "2026-01-03T08:00:00Z", finished_at: "2026-01-03T20:00:00Z", rating: null, review: null,
  },
  ...Array.from({ length: 14 }, (_, index): SeedBook => ({
    user_id: null, title: `Dense Date ${index}`, author: "Fixture Author",
    started_at: "2026-01-04T12:00:00Z", finished_at: null, rating: null, review: null,
  })),
];
