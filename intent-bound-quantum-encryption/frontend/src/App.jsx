import { useState } from "react";
import { useAuth } from "./hooks/useAuth";
import LandingPage       from "./pages/LandingPage";
import AuthPage          from "./pages/AuthPage";
import Dashboard         from "./pages/Dashboard";
import EncryptPage       from "./pages/EncryptPage";
import DecryptPage       from "./pages/DecryptPage";
import FacePage          from "./pages/FacePage";
import SecurityDashboard from "./pages/SecurityDashboard";
import Navbar            from "./components/Navbar";

export default function App() {
  const { token, user, saveAuth, logout, isAuthenticated } = useAuth();
  const [page, setPage] = useState("landing");

  const navigate = p => {
    if (!isAuthenticated && !["landing","login","register"].includes(p)) {
      setPage("landing"); return;
    }
    setPage(p);
  };

  return (
    <div className="app-root">
      {isAuthenticated && (
        <Navbar user={user} navigate={navigate} logout={logout} currentPage={page} />
      )}
      <main>
        {page === "landing"   && <LandingPage navigate={navigate} isAuthenticated={isAuthenticated} />}
        {(page === "login" || page === "register") && <AuthPage mode={page} saveAuth={saveAuth} navigate={navigate} />}
        {isAuthenticated && page === "dashboard" && <Dashboard navigate={navigate} user={user} />}
        {isAuthenticated && page === "encrypt"   && <EncryptPage user={user} navigate={navigate} />}
        {isAuthenticated && page === "decrypt"   && <DecryptPage user={user} navigate={navigate} />}
        {isAuthenticated && page === "face"      && <FacePage navigate={navigate} />}
        {isAuthenticated && page === "security"  && <SecurityDashboard />}
      </main>
    </div>
  );
}
