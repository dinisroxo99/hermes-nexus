import { treeReader } from "./contract-tree-reader.mjs";
import { collectSession } from "./measure-contract-blobs.mjs";
import { balancedOrders } from "./timing-statistics.mjs";

export const strategies = {
  individual: { policy: "full", indexed: false, reuse: false },
  listed: { policy: "full", indexed: true, reuse: false },
  individualReuse: { policy: "full", indexed: false, reuse: true },
  listedReuse: { policy: "full", indexed: true, reuse: true }
};
export const orders = balancedOrders(Object.keys(strategies));

if (process.argv[1] === import.meta.filename) {
  await collectSession({ strategies, orders, reader: treeReader });
}
