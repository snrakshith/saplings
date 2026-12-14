let generation = 0;
/** Prevent responses started under a previous identity from repopulating shared caches. */
export const currentSessionGeneration = () => generation;
export const advanceSessionGeneration = () => ++generation;
