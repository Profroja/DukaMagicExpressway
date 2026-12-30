import { Navigate, createFileRoute } from "@tanstack/react-router";

// Vendors only post products; NasMo staff handle every customer order.
export const Route = createFileRoute("/vendor/orders")({
  component: () => <Navigate to="/vendor" replace />,
});
