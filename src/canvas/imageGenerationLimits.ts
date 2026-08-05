/**
 * Product-level ceiling for a single image-generation request.
 *
 * Keep this separate from provider concurrency: a request may contain up to
 * this many images, while providers can still process them in smaller batches.
 */
export const MAX_IMAGE_GENERATION_COUNT = 10;
