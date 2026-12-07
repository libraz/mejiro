/** An image overlay placed over a page. */
export const OVERLAY_SELECTOR = '.mejiro-reader-image-overlay';

/** Elements whose own press must not be read as a tap on the page. */
export const TAP_BLOCKER_SELECTOR = `button, a, ${OVERLAY_SELECTOR}`;
