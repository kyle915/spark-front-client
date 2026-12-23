/**
 * What a section shows while it loads when it has no placeholder of its own:
 * nothing. Printing reads it and waits (see usePrintEverything).
 */
export const StillLoading = () => <span hidden data-still-loading="" />;

export default StillLoading;
