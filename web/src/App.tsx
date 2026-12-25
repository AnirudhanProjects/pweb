import { lazy, Suspense } from 'react';
import { Redirect, Route, Switch } from 'wouter';
import { LangProvider } from './lib/lang.tsx';
import StartPage from './pages/start/StartPage.tsx';
import { Mishap } from './ui/Mishap.tsx';

// The start page is in the first download. The rest arrives when it is needed.
const PlanPage = lazy(() => import('./pages/plan/PlanPage.tsx'));
const SnapPage = lazy(() => import('./pages/snap/SnapPage.tsx'));
const PersonPage = lazy(() => import('./pages/person/PersonPage.tsx'));
const HowPage = lazy(() => import('./pages/how/HowPage.tsx'));

export function App() {
  return (
    <LangProvider>
      <Mishap>
        <Suspense>
          <Switch>
            <Route path="/" component={StartPage} />
            <Route path="/plan/:id">{({ id }) => <PlanPage key={id} id={id} />}</Route>
            <Route path="/snap/:token">{({ token }) => <SnapPage token={token} />}</Route>
            <Route path="/card/:token">{({ token }) => <PersonPage role="card" token={token} />}</Route>
            <Route path="/care/:token">{({ token }) => <PersonPage role="care" token={token} />}</Route>
            <Route path="/how" component={HowPage} />
            <Route>
              <Redirect to="/" replace />
            </Route>
          </Switch>
        </Suspense>
      </Mishap>
    </LangProvider>
  );
}
