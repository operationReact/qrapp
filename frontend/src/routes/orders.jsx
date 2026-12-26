import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import Navbar from "@/components/shared/Navbar";
import MyOrders from "@/components/orders/my/MyOrders";
import { useAuth } from "@/context/AuthContext";

export const Route = createFileRoute("/orders")({ component: OrdersPage });

function OrdersPage() {
  const navigate = useNavigate(), { user } = useAuth();
  useEffect(() => { if (!user?.token) navigate({ to: "/login", state: { from: "/orders" }, replace: true }); }, [user?.token, navigate]);
  return <div className="page-shell mo-shell"><Navbar /><MyOrders /></div>;
}
