/**
 * Product-level safety ceiling for one queued image-generation batch.
 *
 * The generation service fans the batch out into single-image requests with
 * bounded concurrency. This prevents accidental unbounded spend and memory
 * usage without keeping the old 10-image product limit.
 */
export const MAX_IMAGE_GENERATION_COUNT = 100;
