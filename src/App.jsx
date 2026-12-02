import { useEffect, useState } from 'react';
import { ArrowRight, LogOut, Menu, Route as RouteIcon, X } from 'lucide-react';
import {
  Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate,
} from 'react-router-dom';
import { Account, Auth } from './Account.jsx';
import Admin from './Admin.jsx';
import { Destination, Destinations, Home } from './Explore.jsx';
import MyTrips from './MyTrips.jsx';
import Planner from './Planner.jsx';
import { NoticeProvider } from './ActionNotice.jsx';
import Feedback, { useFeedbackNotifications } from './Feedback.jsx';
import TravelTools from './TravelTools.jsx';
import AdvancedTravel from './AdvancedTravel.jsx';
import CommunityListings from './CommunityListings.jsx';
import TravelReviews from './TravelReviews.jsx';
import { CompanionNotifications } from './CompanionMatches.jsx';
import { api } from './utils.js';

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Tripper home">
      <span className="brand-icon"><RouteIcon size={20} aria-hidden="true" /></span>
      <span>Tripper<span className="brand-dot">.</span></span>
    </Link>
  );
}

function Header({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const unread = useFeedbackNotifications(user?._id);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname, location.search]);

  return (
    <header className="site-header">
      <div className="site-container header-inner">
        <Brand />
        <button className="menu-toggle" type="button" aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open} aria-controls="main-navigation" onClick={() => setOpen(!open)}>
          {open ? <X size={23} /> : <Menu size={23} />}
        </button>
        <div className={open ? 'header-links is-open' : 'header-links'} id="main-navigation">
          <nav className="main-nav" aria-label="Main navigation">
            <NavLink to="/destinations">Explore</NavLink>
            <NavLink to="/planner">Trip Planner</NavLink>
            <NavLink to="/trips">My Trips</NavLink>
            <NavLink to="/community">Community</NavLink>
            <NavLink to="/reviews">Reviews</NavLink>
            <NavLink to="/tools">Travel tools</NavLink>
            <NavLink to="/travel-intelligence">Travel intelligence</NavLink>
            <NavLink to={unread ? '/feedback#my-feedback' : '/feedback'}>Feedback
              {unread > 0 && <span className="support-unread ms-1" role="status" aria-label={unread + ' unread feedback updates'}>{unread}</span>}
            </NavLink>
            {user?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
          </nav>
          <div className="header-actions">
            {user ? (
              <>
                <CompanionNotifications user={user} />
                <NavLink className="account-link" to="/account">My account</NavLink>
                <button className="btn btn-outline-primary sign-out" type="button" onClick={onLogout}>
                  <LogOut size={16} aria-hidden="true" /> Log out
                </button>
              </>
            ) : (
              <>
                <NavLink className="account-link" to="/login">Log in</NavLink>
                <Link className="btn btn-primary" to="/planner">Plan a trip <ArrowRight size={16} aria-hidden="true" /></Link>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-container">
        <div className="footer-grid">
          <div className="footer-about">
            <Brand />
            <p>Plan your days, keep track of the cost, and find travellers headed your way.</p>
          </div>
          <nav aria-label="Plan a trip">
            <h2>Plan a trip</h2>
            <Link to="/planner">Trip planner</Link>
            <Link to="/destinations">Explore destinations</Link>
            <Link to="/tools">Travel tools</Link>
          </nav>
          <nav aria-label="Travel community">
            <h2>Community</h2>
            <Link to="/community">Traveller listings</Link>
            <Link to="/reviews">Reviews</Link>
            <Link to="/trips">My trips</Link>
          </nav>
          <nav aria-label="Travel help and support">
            <h2>Help</h2>
            <Link to="/travel-intelligence">Travel assistant</Link>
            <Link to="/feedback">Feedback and support</Link>
            <Link to="/account">My account</Link>
          </nav>
        </div>
        <div className="footer-base">Tripper | Travel planner and community</div>
      </div>
    </footer>
  );
}

function ReviewsPage({ user }) {
  return <div className="site-container page-section">
    <header className="page-intro">
      <h1>Community reviews</h1>
      <p>See what other travellers thought of a city, hotel or attraction, and share your own experience.</p>
    </header>
    <TravelReviews user={user} />
  </div>;
}

function Protected({ user, loading, admin = false, children }) {
  const location = useLocation();

  if (loading) return <section className="site-container page-section"><p role="status">Checking your session…</p></section>;
  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (admin && user.role !== 'admin') {
    return (
      <section className="site-container page-section">
        <h1>Admin access required</h1>
        <p>This page is available to Tripper administrators.</p>
        <Link className="btn btn-primary" to="/destinations">Explore destinations</Link>
      </section>
    );
  }
  return children;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const request = new AbortController();
    api('/auth/me', { signal: request.signal })
      .then(data => setUser(data.user))
      .catch(error => {
        if (!request.signal.aborted) setMessage(error.message);
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
    return () => request.abort();
  }, []);

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo(0, 0);
      return;
    }
    const frame = requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [location.pathname, location.hash]);

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
      setUser(null);
      setMessage('');
      navigate('/');
    } catch (error) {
      setMessage(error.message);
    }
  }

  function updateUser(nextUser) {
    setUser(nextUser);
    setMessage('');
  }

  return (
    <NoticeProvider>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <Header user={user} onLogout={logout} />
      <main id="main-content">
        {message && (
          <div className="site-container session-alert">
            <div className="alert alert-warning d-flex justify-content-between align-items-center" role="alert">
              {message}
              <button className="btn-close" aria-label="Dismiss message" onClick={() => setMessage('')} />
            </div>
          </div>
        )}
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/destinations" element={<Destinations />} />
          <Route path="/destinations/:id" element={<Destination />} />
          <Route path="/planner" element={<Planner user={user} />} />
          <Route path="/community" element={<CommunityListings user={user} />} />
          <Route path="/reviews" element={<ReviewsPage user={user} />} />
          <Route path="/tools" element={<TravelTools />} />
          <Route path="/travel-intelligence" element={<AdvancedTravel user={user} />} />
          <Route path="/feedback" element={<Feedback user={user} />} />
          <Route path="/planner/:id" element={
            <Protected user={user} loading={loading}><Planner user={user} /></Protected>
          } />
          <Route path="/trips" element={
            <Protected user={user} loading={loading}><MyTrips user={user} /></Protected>
          } />
          <Route path="/login" element={<Auth key="login" mode="login" onUser={updateUser} />} />
          <Route path="/register" element={<Auth key="register" mode="register" onUser={updateUser} />} />
          <Route path="/account" element={
            <Protected user={user} loading={loading}><Account user={user} onUser={updateUser} /></Protected>
          } />
          <Route path="/admin" element={
            <Protected user={user} loading={loading} admin><Admin user={user} /></Protected>
          } />
          <Route path="*" element={
            <section className="site-container page-section">
              <h1>Page not found</h1>
              <Link className="btn btn-primary" to="/">Back to home</Link>
            </section>
          } />
        </Routes>
      </main>
      <Footer />
    </NoticeProvider>
  );
}
