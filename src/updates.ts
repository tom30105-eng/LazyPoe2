// Executable updates are disabled for the isolated TW development fork.
import { invoke } from "@tauri-apps/api/core";

export const logMessage = (message: string) => invoke("log_message", { message }).catch(() => {});
