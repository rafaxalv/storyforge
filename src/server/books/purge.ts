import { registerPurgeStep } from "../jobs/purge";
import { purgeUserFiles } from "../library/files";
import { purgeBooks } from "./books";

/** Registers the books and files purge steps once per process (the worker calls this). */
export function registerBooksPurge(): void {
  registerPurgeStep("books", async (userId) => {
    await purgeBooks(userId);
  });
  registerPurgeStep("files", async (userId) => {
    await purgeUserFiles(userId);
  });
}
