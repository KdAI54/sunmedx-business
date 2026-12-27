/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { HubPublicProvider } from './lib/hubPublic';
import { HomePage } from './pages/HomePage';
import { SolutionsPage } from './pages/SolutionsPage';
import { SparesConsumablesPage } from './pages/SparesConsumablesPage';
import { AmcCmcPage } from './pages/AmcCmcPage';
import { ConsultancyPage } from './pages/ConsultancyPage';
import { ComingSoonPage } from './pages/ComingSoonPage';
import { ContactPage } from './pages/ContactPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { TermsPage } from './pages/TermsPage';
import { RefundPolicyPage } from './pages/RefundPolicyPage';
import { ShippingPolicyPage } from './pages/ShippingPolicyPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { AdminRouter } from './admin/AdminRouter';

export default function App() {
  return (
    <ErrorBoundary>
      <HubPublicProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/admin/*" element={<AdminRouter />} />
            <Route
              path="*"
              element={
                <Layout>
                  <Routes>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/solutions" element={<SolutionsPage />} />
                    <Route path="/spares-consumables" element={<SparesConsumablesPage />} />
                    <Route path="/amc-cmc" element={<AmcCmcPage />} />
                    <Route path="/consultancy" element={<ConsultancyPage />} />
                    <Route path="/coming-soon" element={<ComingSoonPage />} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
                    <Route path="/terms-and-conditions" element={<TermsPage />} />
                    <Route path="/refund-policy" element={<RefundPolicyPage />} />
                    <Route path="/shipping-policy" element={<ShippingPolicyPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </Layout>
              }
            />
          </Routes>
        </BrowserRouter>
      </HubPublicProvider>
    </ErrorBoundary>
  );
}
