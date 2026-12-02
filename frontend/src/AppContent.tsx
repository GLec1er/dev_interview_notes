import { useState } from 'react';
import { RouterProvider } from 'react-router-dom';
import { createAppRouter } from './router';

function AppContent() {
  // Роутер создаётся один раз на монтирование (не на каждый рендер)
  const [router] = useState(createAppRouter);
  return <RouterProvider router={router} />;
}

export default AppContent;
