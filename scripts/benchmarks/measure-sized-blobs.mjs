import { measureGraphs } from "./measure-shrinking-graphs.mjs";
import { balancedOrders } from "./timing-statistics.mjs";

export const orders = balancedOrders(["single", "four", "batch", "sized"]);

if (process.argv[1] === import.meta.filename) await measureGraphs(process.argv.slice(2), orders);
