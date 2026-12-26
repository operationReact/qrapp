import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { setOrderItemReady, updateOrderStatusAdmin } from "@/services/order-service";
import { getBusinessErrorMessage, parseApiError } from "@/lib/api-error-parser";
import { moved, withOrder, withTick } from "@/lib/kitchenQueue";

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
    toast.success(order.paid ? `${order.call} collected, ${order.paid} paid` : `${order.call} ${words}`, { duration: 6000, action: { label: "Undo", onClick: () => back.mutate({ orderId: order.orderId, status: before, reason: "incorrect_advancement" }) } });
  });
  return move;
}

// "always": without a connection a tap fails and goes back at once, instead of looking saved.
const TAP = { mutationKey: ["kitchen-tap"], networkMode: "always" };
const change = (queryClient, orderId, how) => LISTS.forEach((queryKey) => queryClient.setQueriesData({ queryKey }, (data) => withOrder(data, orderId, how)));
const pause = (queryClient) => Promise.all(LISTS.map((queryKey) => queryClient.cancelQueries({ queryKey })));
// While another tap is on its way, a fresh list would briefly undo it.
const refresh = (queryClient) => { if (queryClient.isMutating({ mutationKey: TAP.mutationKey }) === 1) LISTS.forEach((queryKey) => queryClient.invalidateQueries({ queryKey })); };

/** Moves an order to its next (or a previous) stage. It moves on screen at once and goes back if the server refuses. */
export function useMoveOrder(locationId, onSuccess) {
  const queryClient = useQueryClient();
  return useMutation({
    ...TAP,
    mutationFn: ({ orderId, status, reason }) => updateOrderStatusAdmin(orderId, { status, reason }, locationId),
    onMutate: async ({ orderId, status }) => {
      await pause(queryClient);
      let before;
      change(queryClient, orderId, (order) => { before ??= order; return moved(order, status); });
      return before;
    },
    onError: (error, { orderId }, before) => {
      if (before) change(queryClient, orderId, (order) => ({ ...order, status: before.status, stageAgeMinutes: before.stageAgeMinutes, delayed: before.delayed, items: before.items }));
      explain(error);
    },
    onSuccess: (_, order) => onSuccess?.(order),
    onSettled: () => refresh(queryClient),
  });
}

/** Ticks one item. The tick shows at once and goes back if the server refuses it. */
export function useTickItem(locationId) {
  const queryClient = useQueryClient();
  const show = ({ orderId, lineId, ready }) => LISTS.forEach((queryKey) => queryClient.setQueriesData({ queryKey }, (data) => withTick(data, orderId, lineId, ready)));
  return useMutation({
    ...TAP,
    mutationFn: ({ orderId, lineId, ready }) => setOrderItemReady(orderId, lineId, ready, locationId),
    onMutate: async (tick) => {
      await pause(queryClient);
      show(tick);
    },
    onError: (error, tick) => { show({ ...tick, ready: !tick.ready }); explain(error); },
    onSettled: () => refresh(queryClient),
  });
}
