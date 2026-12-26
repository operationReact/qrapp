import { createFileRoute, useLocation } from "@tanstack/react-router";
import OrderPlaced from "@/components/order-placed/OrderPlaced";

export const Route = createFileRoute("/success")({ component: SuccessPage });

function SuccessPage() {
  const { state } = useLocation();
  return <OrderPlaced key={state?.orderId ?? "latest"} checkout={{ paymentMethod: state?.paymentMethod, preOrder: state?.preOrder === true, scheduledLabel: state?.scheduledLabel, orderNumber: state?.orderNumber, orderId: state?.orderId, awardedCoupons: state?.awardedCoupons }} />;
}
