import { ROLE_LABELS } from '@qi/shared';
import { NavLink, Outlet } from 'react-router';
import { useCurrentUser } from './auth/current-user';

export function Layout() {
  const { users, user, selectUser } = useCurrentUser();
  const isEngineer = user?.role === 'QUALITY_ENGINEER';

  return (
    <div className="app">
      <header className="topbar">
        <strong className="brand">Quality Inspection</strong>
        <nav className="nav">
          {isEngineer && <NavLink to="/inspect">Inspect</NavLink>}
          <NavLink to="/inspections">Inspections</NavLink>
          <NavLink to="/dashboard">Dashboard</NavLink>
        </nav>
        <label className="user-switcher">
          <span>Acting as</span>
          <select
            value={user?.id ?? ''}
            onChange={(e) => selectUser(e.target.value)}
            disabled={users.length === 0}
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({ROLE_LABELS[u.role]})
              </option>
            ))}
          </select>
        </label>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
