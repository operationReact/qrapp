import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { setOrderItemReady, updateOrderStatusAdmin } from "@/services/order-service";
import { getBusinessErrorMessage, parseApiError } from "@/lib/api-error-parser";
import { withTick } from "@/lib/kitchenQueue";

const LISTS = [["orders", "admin"], ["pre-orders", "kitchen"]];
const explain = (error) => {
  const parsed = parseApiError(error);
  toast.error(parsed.isBusinessError ? getBusinessErrorMessage(parsed.code, parsed.message) : parsed.message);
};

/** Says what happened and lets a wrong tap be taken back. */
const DONE = { PREPARING: ["is cooking", "ORDER_PLACED"], READY: ["is ready", "PREPARING"], COMPLETED: ["handed over", "READY"] };
export function useNextStage(locationId) {
  const back = useMoveOrder(locationId);
  const move = useMoveOrder(locationId, (order) => {
    const [words, before] = DONE[order.status];
    toast.success(`${order.call} ${words}`, { duration: 6000, action: { label: "Undo", onClick: () => back.mutate({ orderId: order.orderId, status: before, reason: "incorrect_advancement" }) } });
  });
  return move;
}

/** Moves an order to its next (or a previous) stage. */
export function useMoveOrder(locationId, onSuccess) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, status, reason }) => updateOrderStatusAdmin(orderId, { status, reason }, locationId),
    onError: explain,
    onSuccess: (_, order) => {
      onSuccess?.(order);
      return Promise.all(LISTS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}

/** Ticks one item. The tick shows at once and goes back if the server refuses it. */
export function useTickItem(locationId) {
  const queryClient = useQueryClient();
  const show = ({ orderId, lineId, ready }) => LISTS.forEach((queryKey) => queryClient.setQueriesData({ queryKey }, (data) => withTick(data, orderId, lineId, ready)));
  return useMutation({
    mutationKey: ["kitchen-tick"],
    mutationFn: ({ orderId, lineId, ready }) => setOrderItemReady(orderId, lineId, ready, locationId),
    onMutate: async (tick) => {
      await Promise.all(LISTS.map((queryKey) => queryClient.cancelQueries({ queryKey })));
      show(tick);
    },
    onError: (error, tick) => { show({ ...tick, ready: !tick.ready }); explain(error); },
    // While another tick is on its way, a fresh list would briefly undo it.
    onSettled: () => { if (queryClient.isMutating({ mutationKey: ["kitchen-tick"] }) === 1) LISTS.forEach((queryKey) => queryClient.invalidateQueries({ queryKey })); },
  });
}
