import { Card } from '@astryxdesign/core/Card';
import { VStack } from '@astryxdesign/core/VStack';
import { Outlet } from '@tanstack/react-router';
import { Brand } from '../components/Brand';
import { LegalLinks } from '../features/legal/LegalLinks';
import { useI18n } from '../i18n/I18nProvider';

/**
 * Standalone account pages (prototype `layout-account`): no app chrome, the Open Stack logo centred
 * above one 400px card, a way home, and the legal links with the cookie choice under it.
 */
export function AuthLayout() {
  const { t } = useI18n();
  return (
    <div className="auth-layout">
      <main className="auth-main">
        <VStack gap={6} width="100%" maxWidth={400} hAlign="center">
          <Brand className="shell-brand auth-brand" />
          <Card padding={6} width="100%" className="auth-card">
            <Outlet />
          </Card>
        </VStack>
      </main>
      <footer>
        <ul className="shell-footer-links auth-footer" aria-label={t('shell.footer')}>
          <LegalLinks />
        </ul>
      </footer>
    </div>
  );
}
