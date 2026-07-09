export default function Navbar({ user, navigate, logout, currentPage }) {
  const links = [
    { id:"dashboard", label:"Dashboard" },
    { id:"encrypt",   label:"Encrypt"   },
    { id:"decrypt",   label:"Decrypt"   },
    { id:"face",      label:"Face Auth" },
    { id:"security",  label:"Security"  },
  ];
  return (
    <nav className="navbar">
      <div className="navbar-brand" onClick={() => navigate("dashboard")}>
        <div className="brand-icon">Q</div>
        <span className="brand-text">QuantumCipher</span>
      </div>
      <div className="navbar-links">
        {links.map(l => (
          <button key={l.id}
            className={`nav-link ${currentPage === l.id ? "active" : ""}`}
            onClick={() => navigate(l.id)}>
            {l.label}
          </button>
        ))}
      </div>
      <div className="navbar-user">
        <div className="user-badge">{user?.username?.[0]?.toUpperCase()}</div>
        <span className="user-name">{user?.username}</span>
        <button className="logout-btn" onClick={logout}>Sign out</button>
      </div>
    </nav>
  );
}
