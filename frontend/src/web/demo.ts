/** True in a browser, where there is no desktop bridge. Decided before the web client is installed. */
export const isDemo = !('assistant' in window);
