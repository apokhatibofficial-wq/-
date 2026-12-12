import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@medlink/shared/styles.css';
import { App } from './App';
import { DoctorPage, doctorSlugFromPath } from './DoctorPage';
import { HomeRoot } from './Home';
import { PersonRoot, TeamRoot, personFromPath } from './Team';

// medlink.website/ is the home page, /team the team, /team/{name} a team member's profile, /dr/{slug} a doctor's page; everything else is the booking site.
const doctor = doctorSlugFromPath(window.location.pathname);
const home = window.location.pathname === '/';
const team = /^\/team\/?$/.test(window.location.pathname);
const person = personFromPath(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {home ? <HomeRoot /> : team ? <TeamRoot /> : person ? <PersonRoot person={person} /> : doctor ? <DoctorPage slug={doctor} /> : <App />}
  </StrictMode>,
);
