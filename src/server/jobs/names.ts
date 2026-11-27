/** pg-boss queue names. One place, so senders and the worker can't drift apart. */
export const QUEUES = {
  accountPurge: "account.purge",
  /** Removes a deleted book's files from storage. */
  libraryFilesPurge: "library.files.purge",
  /** Daily: removes stored files whose document no longer exists. */
  libraryFilesSweep: "library.files.sweep",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];
