import React, { useState, useEffect } from 'react';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { HomePage } from './pages/HomePage';
import { ToolPage } from './pages/ToolPage';
import { getToolMetadata } from './registry';
import { updateSeoMetadata } from './lib/seo';
import { AuthProvider } from './contexts/AuthContext';
import { VaultModal } from './components/vault/VaultModal';

function resolveRouteFromLocation(): string | null {
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '');
  if (path && getToolMetadata(path)) {
    return path;
  }
  const hash = window.location.hash.replace(/^#\/?/, '').replace(/\/+$/, '');
  if (hash) {
    return hash;
  }
  return path || null;
}

export const App: React.FC = () => {
  const [currentToolId, setCurrentToolId] = useState<string | null>(() => {
    const resolved = resolveRouteFromLocation();
    // Upgrade legacy hash URLs (e.g. /#/protect-pdf -> /protect-pdf) for clean canonical URLs
    if (window.location.hash && resolved) {
      window.history.replaceState(null, '', `/${resolved}`);
    }
    return resolved;
  });

  const [initialSearchQuery] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('q') || '';
  });

  const [isVaultOpen, setIsVaultOpen] = useState(false);

  // Sync dynamic SEO metadata whenever the active tool changes
  useEffect(() => {
    const meta = currentToolId ? getToolMetadata(currentToolId) : null;
    updateSeoMetadata(meta);
  }, [currentToolId]);

  // Keep History API & legacy hash routes in sync with browser Back/Forward
  useEffect(() => {
    const handleRouteChange = () => {
      setCurrentToolId(resolveRouteFromLocation());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener('hashchange', handleRouteChange);
    return () => {
      window.removeEventListener('popstate', handleRouteChange);
      window.removeEventListener('hashchange', handleRouteChange);
    };
  }, []);

  const handleSelectTool = (toolId: string) => {
    if (window.location.pathname !== `/${toolId}`) {
      window.history.pushState(null, '', `/${toolId}`);
    }
    setCurrentToolId(toolId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateHome = () => {
    if (window.location.pathname !== '/' || window.location.hash) {
      window.history.pushState(null, '', '/');
    }
    setCurrentToolId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <AuthProvider>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <Header
          currentToolId={currentToolId}
          onNavigateHome={handleNavigateHome}
          onSelectTool={handleSelectTool}
          onOpenVault={() => setIsVaultOpen(true)}
        />

        <main className="flex-1">
          {currentToolId ? (
            <ToolPage
              toolId={currentToolId}
              onNavigateHome={handleNavigateHome}
            />
          ) : (
            <HomePage
              onSelectTool={handleSelectTool}
              initialSearchQuery={initialSearchQuery}
            />
          )}
        </main>

        <Footer onSelectTool={handleSelectTool} />

        <VaultModal
          isOpen={isVaultOpen}
          onClose={() => setIsVaultOpen(false)}
        />
      </div>
    </AuthProvider>
  );
};

export default App;
