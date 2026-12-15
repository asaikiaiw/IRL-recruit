// Stop the app before running this.
import { rmSync } from "node:fs";
rmSync(".data", { recursive: true, force: true });
console.log("Database removed. It is re-created with demo data the next time the app starts.");
