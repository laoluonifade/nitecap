import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import Home from './pages/Home';

const Flavours = lazy(() => import('./pages/Flavours'));
const Events = lazy(() => import('./pages/Events'));
const Stores = lazy(() => import('./pages/Stores'));
const Order = lazy(() => import('./pages/Order'));
const OrderDesk = lazy(() => import('./pages/OrderDesk'));
const NotFound = lazy(() => import('./pages/NotFound'));

/** Old static-site URLs keep working (bookmarks, Paystack callbacks in flight). */
const LEGACY: Record<string, string> = {
  '/index.html': '/', '/products.html': '/flavours', '/events.html': '/events',
  '/stores.html': '/stores', '/order.html': '/order', '/orders.html': '/orders',
};

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="flavours" element={<Flavours />} />
            <Route path="events" element={<Events />} />
            <Route path="stores" element={<Stores />} />
            <Route path="order" element={<Order />} />
            <Route path="orders" element={<OrderDesk />} />
            {Object.entries(LEGACY).map(([from, to]) => (
              <Route key={from} path={from} element={<Navigate to={{ pathname: to, search: location.search }} replace />} />
            ))}
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
