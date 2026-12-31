/** Letters of an alphabet that is neither Latin nor Ethiopic. */
const STRANGE = /[^\P{L}\p{Script=Latin}\p{Script=Ethiopic}\p{Script=Common}]/u;

/**
 * Small models sometimes slip a Korean or Hebrew word into Amharic. It is only
 * strange when neither the shop nor the customer (`sources`) writes like that.
 */
export const hasStrangeLetters = (reply, ...sources) => STRANGE.test(reply) && !sources.some((text) => STRANGE.test(text));
