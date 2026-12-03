export interface SeedReading {
  user_id: string;
  title: string;
  author: string | null;
  format?: string;
  started_at: string;
  finished_at: string | null;
  rating: number | null;
  review: string | null;
}

// A year of overlapping reading, including same-day and exactly two-week reads.
export const localReadings: SeedReading[] = [
  {
    user_id: "900000000000000001", title: "The Lantern Archive", author: null, format: "Audiobook",
    started_at: "2025-12-02T12:00:00Z", finished_at: "2025-12-21T12:00:00Z",
    rating: 5, review: "A quiet mystery with a satisfying ending.",
  },
  {
    user_id: "900000000000000002", title: "A Map of Rain", author: "Elian Moss",
    started_at: "2025-12-20T12:00:00Z", finished_at: "2026-01-09T12:00:00Z",
    rating: 4, review: "The setting stayed with me long after the final page.",
  },
  {
    user_id: "900000000000000001", title: "The Orchard Clock", author: "June Rowan",
    started_at: "2026-01-04T12:00:00Z", finished_at: "2026-02-08T12:00:00Z",
    rating: 4, review: "An inventive story about memory and family.",
  },
  {
    user_id: "900000000000000003", title: "Rooms for Winter", author: "Tess Bell",
    started_at: "2026-02-02T12:00:00Z", finished_at: "2026-02-26T12:00:00Z",
    rating: 3, review: "A gentle read with some memorable characters.",
  },
  {
    user_id: "900000000000000002", title: "The River Index", author: "Niko Hart",
    started_at: "2026-02-20T12:00:00Z", finished_at: "2026-03-19T12:00:00Z",
    rating: 5, review: "Thoughtful and full of small surprises.",
  },
  {
    user_id: "900000000000000003", title: "A Small Constellation", author: "Ada Field",
    started_at: "2026-03-07T08:00:00Z", finished_at: "2026-03-07T20:00:00Z",
    rating: 4, review: "Short, warm, and easy to finish in a day.",
  },
  {
    user_id: "900000000000000001", title: "The Glass Garden", author: "Mara Vale",
    started_at: "2026-04-01T12:00:00Z", finished_at: "2026-04-28T12:00:00Z",
    rating: 5, review: "Beautifully paced, with an ending worth discussing.",
  },
  {
    user_id: "900000000000000002", title: "Notes from the Harbor", author: "Elian Moss",
    started_at: "2026-04-17T12:00:00Z", finished_at: "2026-05-21T12:00:00Z",
    rating: 4, review: "I enjoyed the shifting perspectives and coastal setting.",
  },
  {
    user_id: "900000000000000003", title: "The Paper House", author: "June Rowan",
    started_at: "2026-05-13T12:00:00Z", finished_at: "2026-06-08T12:00:00Z",
    rating: 4, review: "A thoughtful look at the places people call home.",
  },
  {
    user_id: "900000000000000001", title: "The Last Green Path", author: "Tess Bell",
    started_at: "2026-06-02T12:00:00Z", finished_at: "2026-07-01T12:00:00Z",
    rating: 3, review: "A slow beginning that rewards patience.",
  },
  {
    user_id: "900000000000000002", title: "A Thread of Summer", author: "Niko Hart",
    started_at: "2026-06-22T12:00:00Z", finished_at: "2026-07-23T12:00:00Z",
    rating: 5, review: "The friendships felt especially vivid.",
  },
  {
    user_id: "900000000000000003", title: "The Quiet Observatory", author: "Ada Field",
    started_at: "2026-07-20T12:00:00Z", finished_at: "2026-08-25T12:00:00Z",
    rating: 4, review: "An absorbing story with a lovely sense of wonder.",
  },
  {
    user_id: "900000000000000001", title: "Salt and Ink", author: "Mara Vale",
    started_at: "2026-08-16T12:00:00Z", finished_at: "2026-09-20T12:00:00Z",
    rating: 4, review: "The writing made an ordinary journey feel significant.",
  },
  {
    user_id: "900000000000000002", title: "The September Letters", author: "Elian Moss",
    started_at: "2026-09-11T12:00:00Z", finished_at: "2026-10-16T12:00:00Z",
    rating: 5, review: "A moving story told with care and restraint.",
  },
  {
    user_id: "900000000000000003", title: "The Copper Window", author: "June Rowan",
    started_at: "2026-10-08T12:00:00Z", finished_at: "2026-11-11T12:00:00Z",
    rating: 4, review: "The characters made this a rewarding read.",
  },
  {
    user_id: "900000000000000001", title: "An Atlas of Evenings", author: "Tess Bell",
    started_at: "2026-11-02T12:00:00Z", finished_at: "2026-12-02T12:00:00Z",
    rating: 5, review: "An excellent close to the reading year.",
  },
  {
    user_id: "900000000000000003", title: "Fourteen Days of Light", author: "Ada Field",
    started_at: "2026-11-18T12:00:00Z", finished_at: "2026-12-02T12:00:00Z",
    rating: 4, review: "A hopeful story that fit perfectly into two weeks of reading.",
  },
  {
    user_id: "900000000000000001", title: "A Week by the Sea", author: "Mara Vale",
    started_at: "2026-11-25T12:00:00Z", finished_at: "2026-12-02T12:00:00Z",
    rating: 4, review: "Seven days with a small coastal town and its generous characters.",
  },
  {
    user_id: "900000000000000002", title: "One Day, One Journey", author: "Elian Moss",
    started_at: "2026-12-01T12:00:00Z", finished_at: "2026-12-02T12:00:00Z",
    rating: 5, review: "A compact journey I read over one day, with an ending that lingered.",
  },
  {
    user_id: "900000000000000002", title: "The Unfinished Passage", author: "Niko Hart",
    started_at: "2026-11-02T12:00:00Z", finished_at: null, rating: null, review: null,
  },
];
