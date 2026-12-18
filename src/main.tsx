import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from './App'
import { installDevAuth } from './admin/devAuth'
import { initKeycloak, installKeycloakAuth } from './admin/keycloakAuth'

// No-op outside dev mode. Installed here rather than in a component because
// it has to be in place before the first render issues a request.
installDevAuth()
installKeycloakAuth()

// Both no-ops unless VITE_KEYCLOAK_URL is set. The render waits for the
// silent SSO check, so the first checkAuth already knows whether a Keycloak
// session exists - see initKeycloak.
initKeycloak().then(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <BrowserRouter>
      <App />
    </BrowserRouter>
  )
})
