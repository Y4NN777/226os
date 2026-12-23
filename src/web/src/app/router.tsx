import { LinkProvider } from '@astryxdesign/core/Link';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useRouterState,
  type RouterHistory,
} from '@tanstack/react-router';
import { RouterAnchor } from '../components/RouterAnchor';
import { useI18n } from '../i18n/I18nProvider';
import type { MessageKey } from '../i18n/messages';
import { BuildPage } from '../features/build/BuildPage';
import { ProjectPage } from '../features/build/ProjectPage';
import { validateBuildSearch, validateProjectSearch } from '../features/build/routeSearch';
import { ConnectPage } from '../features/connect/ConnectPage';
import { validateConnectSearch } from '../features/connect/routeSearch';
import { ConsentLayer } from '../features/consent/ConsentLayer';
import { DiscoverPage } from '../features/discover/DiscoverPage';
import { ResourcePage } from '../features/discover/ResourcePage';
import { validateDiscoverSearch } from '../features/discover/routeSearch';
import { ForgotPasswordPage } from '../features/identity/ForgotPasswordPage';
import { ResetPasswordPage } from '../features/identity/ResetPasswordPage';
import { validateSignInSearch } from '../features/identity/routeSearch';
import { SignInPage } from '../features/identity/SignInPage';
import { SignUpPage } from '../features/identity/SignUpPage';
import { VerifyEmailPage } from '../features/identity/VerifyEmailPage';
import { WelcomePage } from '../features/identity/WelcomePage';
import { IndustryPage } from '../features/industry/IndustryPage';
import { validateIndustrySearch } from '../features/industry/routeSearch';
import { FollowsPage } from '../features/follow/FollowsPage';
import { NotificationsPage } from '../features/notifications/NotificationsPage';
import { ModerationPage } from '../features/moderation/ModerationPage';
import { SourcesPage } from '../features/sources/SourcesPage';
import { validateSourcesSearch } from '../features/sources/routeSearch';
import { ArticlePage } from '../features/learn/ArticlePage';
import { LearnPage } from '../features/learn/LearnPage';
import { validateLearnSearch, validateWriteSearch } from '../features/learn/routeSearch';
import { SeriesPage } from '../features/learn/SeriesPage';
import { WritePage } from '../features/learn/WritePage';
import { CookiesPage } from '../features/legal/CookiesPage';
import { PrivacyPage, TermsPage } from '../features/legal/LegalText';
import { HelpPage } from '../features/help/HelpPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { NotFound } from '../features/NotFound';
import { validateSetupSearch } from '../features/setups/routeSearch';
import { SetupPage } from '../features/setups/SetupPage';
import { WriteSetupPage } from '../features/setups/WriteSetupPage';
import { validateSearchSearch } from '../features/search/routeSearch';
import { SearchPage } from '../features/search/SearchPage';
import { validateSolveSearch } from '../features/solve/routeSearch';
import { QuestionPage } from '../features/solve/QuestionPage';
import { SolvePage } from '../features/solve/SolvePage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { AuthLayout } from './AuthLayout';
import { IndexPage } from './IndexPage';
import { FrameError, PageError } from './PageError';
import { Shell } from './Shell';
import { usePageTitle } from './usePageTitle';

function titleKey(pathname: string): MessageKey {
  if (pathname === '/') return 'landing.title';
  if (pathname === '/parametres' || pathname === '/settings') return 'settings.title';
  if (pathname === '/discover' || pathname.startsWith('/discover/')) return 'discover.title';
  if (pathname === '/ecrire') return 'learn.write.title';
  if (pathname === '/moderation') return 'moderation.title';
  if (pathname === '/suivis') return 'follow.title';
  if (pathname === '/notifications') return 'notice.title';
  if (pathname === '/apprendre/ou-s-informer') return 'sources.title';
  if (pathname === '/apprendre/a-suivre') return 'industry.title';
  if (pathname === '/apprendre' || pathname.startsWith('/apprendre/')) return 'learn.title';
  if (pathname === '/connect/partager') return 'setups.write.title';
  if (pathname.startsWith('/connect/facons/')) return 'setups.profile.title';
  if (pathname === '/connect') return 'connect.title';
  if (pathname === '/recherche') return 'search.title';
  if (pathname === '/solve' || pathname.startsWith('/questions/')) return 'solve.title';
  if (pathname === '/build' || pathname.startsWith('/build/')) return 'build.title';
  if (pathname.startsWith('/profils/')) return 'account.profile';
  if (pathname === '/connexion') return 'identity.signIn.title';
  if (pathname === '/inscription') return 'identity.signUp.title';
  if (pathname === '/verifier-email') return 'identity.verify.title';
  if (pathname === '/mot-de-passe-oublie') return 'identity.forgot.title';
  if (pathname === '/reinitialiser') return 'identity.reset.title';
  if (pathname === '/bienvenue') return 'identity.welcome.anonymous.title';
  if (pathname === '/aide') return 'help.title';
  if (pathname === '/cookies') return 'legal.cookies.title';
  if (pathname === '/confidentialite') return 'legal.privacy.title';
  if (pathname === '/conditions') return 'legal.terms.title';
  return 'notFound.title';
}

function RouteTitle() {
  const { t } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  usePageTitle(t(titleKey(pathname)));
  return null;
}

function Root() {
  return (
    <LinkProvider component={RouterAnchor}>
      <RouteTitle />
      <Outlet />
      <ConsentLayer />
    </LinkProvider>
  );
}

// Code-based routing: fully typed, no route-tree generator or router plugin, so no
// generated file lands in src (and none needs a coverage exclusion).
const rootRoute = createRootRoute({
  component: Root,
  notFoundComponent: NotFound,
  errorComponent: FrameError,
});

// Pages inside the app chrome.
const appLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  component: Shell,
  errorComponent: FrameError,
});
const homeRoute = createRoute({ getParentRoute: () => appLayout, path: '/', component: IndexPage });
const settingsRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/parametres',
  component: SettingsPage,
});
// Old address kept working (bookmarks, earlier links).
const legacySettingsRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/settings',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirect API
    throw redirect({ to: '/parametres' });
  },
});
const discoverRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/discover',
  component: DiscoverPage,
  validateSearch: validateDiscoverSearch,
});
const resourceRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/discover/$resourceId',
  component: ResourcePage,
});
const writeRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/ecrire',
  component: WritePage,
  validateSearch: validateWriteSearch,
});
const learnRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/apprendre',
  component: LearnPage,
  validateSearch: validateLearnSearch,
});
const industryRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/apprendre/a-suivre',
  component: IndustryPage,
  validateSearch: validateIndustrySearch,
});
const followsRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/suivis',
  component: FollowsPage,
});
const notificationsRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/notifications',
  component: NotificationsPage,
});
const moderationRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/moderation',
  component: ModerationPage,
});
const sourcesRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/apprendre/ou-s-informer',
  component: SourcesPage,
  validateSearch: validateSourcesSearch,
});
const articleRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/apprendre/articles/$articleId',
  component: ArticlePage,
});
const seriesRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/apprendre/suites/$seriesId',
  component: SeriesPage,
});
// Old address kept working (bookmarks, earlier links).
const legacySeriesRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/apprendre/formations/$seriesId',
  beforeLoad: ({ params }) => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirect API
    throw redirect({ to: '/apprendre/suites/$seriesId', params });
  },
});
const connectRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/connect',
  component: ConnectPage,
  validateSearch: validateConnectSearch,
});
const writeSetupRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/connect/partager',
  component: WriteSetupPage,
});
const setupRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/connect/facons/$setupId',
  component: SetupPage,
  validateSearch: validateSetupSearch,
});
const searchRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/recherche',
  component: SearchPage,
  validateSearch: validateSearchSearch,
});
const solveRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/solve',
  component: SolvePage,
  validateSearch: validateSolveSearch,
});
const questionRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/questions/$questionId',
  component: QuestionPage,
});

// Build: project list and detail.
const buildRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/build',
  component: BuildPage,
  validateSearch: validateBuildSearch,
});
const projectRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/build/$projectId',
  component: ProjectPage,
  validateSearch: validateProjectSearch,
});

// Member profile.
const profileRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/profils/$username',
  component: ProfilePage,
});

// Help and legal pages, linked from every footer.
const helpRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/aide',
  component: HelpPage,
});
const cookiesRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/cookies',
  component: CookiesPage,
});
const privacyRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/confidentialite',
  component: PrivacyPage,
});
const termsRoute = createRoute({
  getParentRoute: () => appLayout,
  path: '/conditions',
  component: TermsPage,
});

// Standalone account pages (no app chrome).
const authLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: 'auth',
  component: AuthLayout,
  errorComponent: FrameError,
});
const signInRoute = createRoute({
  getParentRoute: () => authLayout,
  path: '/connexion',
  component: SignInPage,
  validateSearch: validateSignInSearch,
});
const signUpRoute = createRoute({
  getParentRoute: () => authLayout,
  path: '/inscription',
  component: SignUpPage,
});
const verifyEmailRoute = createRoute({
  getParentRoute: () => authLayout,
  path: '/verifier-email',
  component: VerifyEmailPage,
});
const forgotPasswordRoute = createRoute({
  getParentRoute: () => authLayout,
  path: '/mot-de-passe-oublie',
  component: ForgotPasswordPage,
});
const resetPasswordRoute = createRoute({
  getParentRoute: () => authLayout,
  path: '/reinitialiser',
  component: ResetPasswordPage,
});
const welcomeRoute = createRoute({
  getParentRoute: () => authLayout,
  path: '/bienvenue',
  component: WelcomePage,
});

const routeTree = rootRoute.addChildren([
  appLayout.addChildren([
    homeRoute,
    settingsRoute,
    legacySettingsRoute,
    discoverRoute,
    resourceRoute,
    writeRoute,
    learnRoute,
    industryRoute,
    sourcesRoute,
    moderationRoute,
    followsRoute,
    notificationsRoute,
    articleRoute,
    seriesRoute,
    legacySeriesRoute,
    connectRoute,
    writeSetupRoute,
    setupRoute,
    searchRoute,
    solveRoute,
    questionRoute,
    buildRoute,
    projectRoute,
    profileRoute,
    helpRoute,
    cookiesRoute,
    privacyRoute,
    termsRoute,
  ]),
  authLayout.addChildren([
    signInRoute,
    signUpRoute,
    verifyEmailRoute,
    forgotPasswordRoute,
    resetPasswordRoute,
    welcomeRoute,
  ]),
]);

/** Builds the route tree's router; tests pass a memory `history`. */
export function createAppRouter(options?: { history?: RouterHistory }) {
  return createRouter({
    routeTree,
    // A page that crashes keeps its frame; the routes that draw a frame bring their own screen.
    defaultErrorComponent: PageError,
    ...(options?.history ? { history: options.history } : {}),
  });
}

/** The router type registered with TanStack Router for typed links and search params. */
export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
