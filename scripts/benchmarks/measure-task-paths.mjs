import { measureConfirmation } from "./measure-bounded-confirmation.mjs";
import { balancedOrders } from "./timing-statistics.mjs";

export const orders = balancedOrders(["individual", "two", "task", "collect"]);

if (process.argv[1] === import.meta.filename) await measureConfirmation(process.argv.slice(2), orders);
