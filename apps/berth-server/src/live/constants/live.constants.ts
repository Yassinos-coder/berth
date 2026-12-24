export const LIVE_PATH = '/api/live';
export const LIVE_CHANNEL = 'berth_live';
/** Changes arriving within this window reach the browser as one message. */
export const CHANGE_FLUSH_MS = 500;
export const LOG_FLUSH_MS = 150;
export const MAX_LOG_BATCH = 500;
/** Service list usage figures are refreshed at most this often. */
export const USAGE_INTERVAL_MS = 5000;
export const MAX_WATCHED_SERVICES = 20;
export const MAX_SOCKETS_PER_USER = 20;
export const MAX_SOCKETS = 500;
export const MAX_CLIENT_MESSAGE_BYTES = 1024;
export const MESSAGE_WINDOW_MS = 10_000;
export const MAX_MESSAGES_PER_WINDOW = 60;
export const HEARTBEAT_MS = 30_000;
/** Above this much unsent data a slow browser is skipped; above the hard limit it is dropped. */
export const SOFT_BUFFER_BYTES = 1 << 20;
export const HARD_BUFFER_BYTES = 8 << 20;
