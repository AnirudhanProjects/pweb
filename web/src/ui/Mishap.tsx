import { Component, type ReactNode } from 'react';

/** Last resort when a screen breaks: plain words and a way back, in both languages because we may not know which one is set. */
export class Mishap extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="desk-work" role="alert">
        <h1>This page stopped working. Your plan is saved.</h1>
        <p lang="fr">Cette page a cessé de fonctionner. Votre plan est enregistré.</p>
        <p>
          <a href={location.href}>Open it again / Abrir otra vez</a>
        </p>
      </main>
    );
  }
}
