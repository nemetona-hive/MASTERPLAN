import { DraftStore, SessionDraftContext } from "./utils/session-state.js";
import { useProjects } from "./useProjects.js";
import { ProjectContext } from "./components/ProjectMenu.jsx";
import { React, ReactDOM, useState } from "./react-globals.js";
import { SheetConcrete } from "./components/Concrete.jsx";
import { SheetGypsum } from "./components/Gypsum.jsx";
import { SheetGoldenRatio } from "./components/GoldenRatio.jsx";
import { SheetGuider } from "./components/Guider.jsx";
import { SheetHome } from "./components/Home.jsx";
import { PipeWrapCalculator } from "./components/PipeWrapCalculator.jsx";
import { SheetSurfaceLayout } from "./components/SurfaceLayout.jsx";
import { SheetSymmetricLayout } from "./components/SymmetricLayout.jsx";
import { SheetTimesheet } from "./components/Timesheet.jsx";
import { AppNav } from "./Nav.jsx";
import { PageErrorBoundary } from "./components/PageErrorBoundary.jsx";
import { ThemeButton } from "./components/ThemeButton.jsx";
import { UndoButtons } from "./components/UndoButtons.jsx";
import { installFieldUndo } from "./utils/field-undo.js";
import { COMPACT_NAV_MEDIA_QUERY, MOBILE_MEDIA_QUERY, isCompactNavViewport, isMobileViewport } from "./shared.jsx";

/* ── The NEMETONA wordmark ─────────────────────────────────────────────────
 *
 * Geometry declared ONCE and cloned by each layer. These shapes carry no fill
 * or stroke of their own on purpose — that is what lets one set of paths be
 * painted as shadow, bloom and glyph by the three <g> layers in the header.
 * Styling lives in src/styles/20-shell.css; nothing about how this looks is
 * decided here.
 *
 * Ported from MONEYFLOW, where the same mark is drawn the same way. The paths
 * are byte-identical to the ones MASTERPLAN already shipped — this changes how
 * the wordmark is PAINTED, not what it is.
 */
const LOGO_GEOMETRY = (
  <>
    <polygon id="lg-n1" points="34.23 46.06 5.83 15.34 5.61 45.44 .13 45.39 .22 .83 28.71 31.46 28.84 2.64 34.28 2.68 34.23 46.06" />
    <path id="lg-e1" d="M77.95,20.88c.63,1.15.57,3.5.25,5.35l-15.41.14.04,13.59h20.13c.37,1.36.45,3.51.35,5.38l-26.47-.07-.04-42.69,25.74-.05.05,5.46-19.91.03.13,12.72c2.58-.23,4.57-.29,7.08-.19l8.08.33Z" />
    <polygon id="lg-m" points="139.77 17.47 124.34 36.01 109.47 17.34 109.33 45.2 103.74 45.47 103.78 1.73 124.43 26.68 145.78 1.24 146.04 45.35 140.11 45.17 139.77 17.47" />
    <path id="lg-e2" d="M188.78,20.77l.05,5.6-15.54-.03-.02,13.58,19.81.04.23,5.41-25.52.02-.06-42.84,25.22-.02-.04,5.5-19.6.02.05,12.67c3.4-.19,5.96-.28,9.01-.18l6.42.22Z" />
    <polygon id="lg-t" points="228.58 45.3 222.92 45.41 222.92 8.13 210.46 8.01 210.74 2.51 240.7 2.52 240.71 8.06 228.79 8.06 228.58 45.3" />
    <path id="lg-o" d="M298.6,23.64c0,12.05-9.77,21.82-21.82,21.82s-21.82-9.77-21.82-21.82,9.77-21.82,21.82-21.82,21.82,9.77,21.82,21.82ZM292.72,23.54c0-8.83-7.16-15.99-15.99-15.99s-15.99,7.16-15.99,15.99,7.16,15.99,15.99,15.99,15.99-7.16,15.99-15.99Z" />
    <polygon id="lg-n2" points="353.08 45.8 323.34 14.85 323.22 45.43 317.7 45.27 317.73 .31 347.49 31.92 347.38 2.79 353.21 2.64 353.08 45.8" />
    <polygon id="lg-a" points="391.02 14.13 377.36 45.29 370.64 45.12 391.01 .77 410.67 45.08 404.24 45.3 391.02 14.13" />
    <rect id="lg-r1" x=".13" y="57.59" width="174.77" height="1.36" />
    <rect id="lg-r2" x="235.9" y="56.91" width="174.77" height="1.36" />
  </>
);

/* Reading order, which is NOT the order the shapes are declared in above and
   is not the order the original export had them in either. `--i` is the
   shape's place in the word, and the stagger runs along it — declaration order
   would send the wave across the mark in the sequence Illustrator happened to
   write. */
const LOGO_SHAPE_IDS = ["lg-n1", "lg-e1", "lg-m", "lg-e2", "lg-t", "lg-o", "lg-n2", "lg-a", "lg-r1", "lg-r2"];

/* --i is written as a string: React appends "px" to bare numbers for some
   style properties, and a unit here would break the delay calc(). */
function LogoLayer({ className, filter }) {
  return (
    <g className={className} filter={filter}>
      {LOGO_SHAPE_IDS.map((id, i) => (
        <use key={id} href={"#" + id} style={{ "--i": String(i) }} />
      ))}
    </g>
  );
}

// ── App root ──────────────────────────────────────────────────────────────────

/* The sidebar as the user last set it (button or Ctrl+B): true, false, or null
   until they do. A preference of this browser, like the theme, so it lives in
   localStorage and is kept with or without a project — it belongs to no page,
   so per-page projects cannot hold it. Only the user's choice is stored, never
   a collapse the viewport made on its own. */
const NAV_KEY = "masterplan.nav";
const readNavPref = () => {
  try {
    const saved = localStorage.getItem(NAV_KEY);
    return saved === "open" ? true : saved === "closed" ? false : null;
  } catch { return null; }
};
const writeNavPref = open => {
  try { localStorage.setItem(NAV_KEY, open ? "open" : "closed"); } catch { /* private mode */ }
};

// Read page id from URL hash, fallback to "home"
const getHashPage = () => {
  const hash = window.location.hash.replace("#", "");
  return PAGES.some(p => p.id === hash) ? hash : "home";
};

/* Memoised: the menu, the theme and the offline line are App's state too, and
   none of them redraws a layout of thousands of pieces. */
const MainPageContent = React.memo(function MainPageContent({ page, setPage, sh, setSh, sym, setSym, grItems, setGrItems, panelOpen, setPanelOpen, projectsAvailable, projectName }) {
  const pageMeta = PAGES.find(pg => pg.id === page);

  if (page === "home") {
    return <div id="page-home" className="page-main-full"><SheetHome setPage={setPage} projectsAvailable={projectsAvailable} /></div>;
  }

  let content = null;
  let wrapperClass = "page-main-full";

  if (page === "concrete") {
    content = <SheetConcrete />;
  } else if (page === "gypsum") {
    content = <SheetGypsum projectName={projectName} />;
    wrapperClass = "main-data";
  } else if (page === "timesheet") {
    content = <SheetTimesheet />;
  } else if (page === "golden-ratio") {
    content = <SheetGoldenRatio grItems={grItems} setGrItems={setGrItems} />;
    wrapperClass = "main-data";
  } else if (page === "pipe-wrap") {
    content = <PipeWrapCalculator />;
  } else if (page === "guider") {
    content = <SheetGuider />;
    wrapperClass = "main-data";
  } else if (page === "symmetric-layout") {
    content = <SheetSymmetricLayout sym={sym} setSym={setSym} />;
    wrapperClass = "main-data";
  } else if (pageMeta) {
    content = <SheetSurfaceLayout sh={sh} setSh={setSh} panelOpen={panelOpen} setPanelOpen={setPanelOpen} />;
    wrapperClass = "main-data";
  }

  return <div className={wrapperClass}>{content}</div>;
});

function App() {
  const drafts = React.useRef(new DraftStore());
  const [offline, setOffline] = React.useState(() => !navigator.onLine);
  React.useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  const [page, setPageState]                = useState(getHashPage);
  
  // Track mobile state reactively — updates on resize/rotate
  const [isMobile, setIsMobile]            = React.useState(isMobileViewport);
  /* Expanded only when there is room for it: mobile has its own drawer, and a
     tablet cannot afford 260px of sidebar next to a 384px control column. */
  /* Where the screen has room, the sidebar is as the user last left it. */
  const navPref = React.useRef(readNavPref());
  const roomyNav = () => !isMobileViewport() && !isCompactNavViewport() && navPref.current !== false;
  const [navOpen, setNavOpen]               = React.useState(roomyNav);
  const setNavOpenByUser = value => {
    const next = typeof value === "function" ? value(navOpen) : value;
    setNavOpen(next);
    // A phone's drawer is its own thing; the choice is the desktop sidebar's.
    if (!isMobileViewport()) { navPref.current = next; writeNavPref(next); }
  };
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [theme, setTheme]                   = useState(savedTheme);

  // Sync page state with URL hash. Stable, so the memoised page below keeps.
  const setPage = React.useCallback(id => {
    // Choosing the page already shown is not a new place to go back to.
    if (id === getHashPage()) return;
    if (id === "home") {
      history.pushState(null, "", window.location.pathname);
    } else {
      history.pushState(null, "", "#" + id);
    }
    setPageState(id);
  }, []);

  // The tab title follows the page, so history and the tab strip say where you are.
  React.useEffect(() => {
    const meta = PAGES.find(p => p.id === page);
    document.title = page === "home" || !meta ? "Nemetona MASTERPLAN" : `${meta.title} — Nemetona MASTERPLAN`;
  }, [page]);

  // Handle browser back/forward. The phone's menu shuts too: Back changed the
  // page underneath it and left it covering the page it had gone to.
  React.useEffect(() => {
    const onPop = () => { setPageState(getHashPage()); setMobileMenuOpen(false); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Follow the stylesheet's own breakpoint rather than a second opinion about
  // it — MOBILE_MEDIA_QUERY is the string app.css is written against. Listening
  // to the query also means one re-render per actual crossing, where the old
  // resize listener fired on every URL-bar nudge and every soft-keyboard open.
  React.useEffect(() => {
    const mq = typeof window.matchMedia === "function"
      ? window.matchMedia(MOBILE_MEDIA_QUERY)
      : null;
    if (!mq) return undefined;

    const onCross = e => {
      setIsMobile(e.matches);
      setMobileMenuOpen(false);
      // Leaving mobile does not automatically mean there is room for the full
      // sidebar — 800px is desktop layout on a tablet-width screen.
      if (!e.matches) setNavOpen(roomyNav());
    };
    // Rotating usually stays on the same side of the query, so it arrives as no
    // change event — but every button has moved out from under the thumb that
    // was reaching for it, so the drawer closes on that too.
    const onRotate = () => setMobileMenuOpen(false);

    /* Collapse the sidebar to its icon strip once the viewport can no longer
       carry it beside the control column. Mobile owns the nav below its own
       breakpoint, so this stands aside there. */
    const compact = typeof window.matchMedia === "function"
      ? window.matchMedia(COMPACT_NAV_MEDIA_QUERY)
      : null;
    const onCompact = e => {
      if (isMobileViewport()) return;
      setNavOpen(!e.matches && navPref.current !== false);
    };

    mq.addEventListener("change", onCross);
    if (compact) compact.addEventListener("change", onCompact);
    window.addEventListener("orientationchange", onRotate);
    return () => {
      mq.removeEventListener("change", onCross);
      if (compact) compact.removeEventListener("change", onCompact);
      window.removeEventListener("orientationchange", onRotate);
    };
  }, []);

  /* Enter in any input commits by blurring the field (matches NumInput button
     intent). Not in a <form>: there Enter submits, and preventDefault here
     would cancel the submit (the project dialog's Create and Rename). */
  React.useEffect(() => {
    const onEnterCommit = e => {
      if (e.key !== "Enter" || e.defaultPrevented || e.isComposing) return;
      const target = e.target;
      if (!(target instanceof HTMLInputElement) || target.form) return;
      e.preventDefault();
      target.blur();
    };
    window.addEventListener("keydown", onEnterCommit);
    return () => window.removeEventListener("keydown", onEnterCommit);
  }, []);

  /* Undo inside a text field, replacing the native stack the app keeps
     truncating. One delegated listener covers every input in the app; see
     src/utils/field-undo.js for why it is not a hook. */
  React.useEffect(() => installFieldUndo(), []);

  // Ctrl/Cmd+B toggles the sidebar — mobile gets its overlay menu instead
  React.useEffect(() => {
    const onToggleShortcut = e => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "b") return;
      e.preventDefault();
      if (isMobile) setMobileMenuOpen(o => !o);
      else setNavOpenByUser(!navOpen);
    };
    window.addEventListener("keydown", onToggleShortcut, true);
    return () => window.removeEventListener("keydown", onToggleShortcut, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile, navOpen]);

  React.useEffect(() => {
    try { localStorage.setItem("theme", theme); } catch {}
    applyTheme(theme);
  }, [theme]);

  const [sh,      setSh]      = useState(DEFAULT_SH);
  const [sym,     setSym]     = useState(DEFAULT_SYM);
  const [grItems, setGrItems] = useState(DEFAULT_GR);
  const [layoutPanelsOpen, setLayoutPanelsOpen] = useState({ s1: false, s2: false, s3: false, s4: false });

  /* Projects, local mode only, one set per page (src/useProjects.js): a
     page's drafts plus whichever of App's own state that page owns. Opening
     one sets only its own page's share, merged over the defaults, so a
     project saved before a field existed opens with that field at its
     default rather than missing. */
  const projects = useProjects({
    drafts: drafts.current,
    appState: { sh, sym, grItems },
    appDefaults: { sh: DEFAULT_SH, sym: DEFAULT_SYM, grItems: DEFAULT_GR },
    applyAppState: (owner, app) => {
      if (owner === "pattern-layout") {
        setSh(app.sh && typeof app.sh === "object" ? { ...DEFAULT_SH, ...app.sh } : DEFAULT_SH);
        setLayoutPanelsOpen(o => ({ ...o, ready: false }));
      }
      if (owner === "symmetric-layout") setSym(app.sym && typeof app.sym === "object" ? { ...DEFAULT_SYM, ...app.sym } : DEFAULT_SYM);
      if (owner === "golden-ratio") setGrItems(Array.isArray(app.grItems) ? app.grItems : DEFAULT_GR);
    }
  });
  /* The routed page's own project controls, for its <ProjectSection />.
     Pattern Layouts is served by the fallback route, so an unknown id is it. */
  const projectPage = page === "home" ? null : PAGES.some(p => p.id === page) ? page : "pattern-layout";
  const pageProjects = projectPage
    ? { ...projects.forPage(projectPage), title: PAGES.find(p => p.id === projectPage)?.title || "" }
    : null;
  /* The routed page's identity: the route, and its epoch, which moves when a
     project is opened, closed or created and remounts the page with it. */
  const pageKey = `${page}:${projects.epochs[projectPage] || 0}`;

  /* Reserve the bar's measured height, including wrapping and safe-area
     padding. Keyed on the remount, not the route: a project opened on the
     same page replaces the bar, and an observer left on the old, detached
     one wrote 0px under a bar still 100px tall. */
  React.useEffect(() => {
    const bar = document.querySelector(".layout-split > :nth-child(2)");
    if (!bar || typeof ResizeObserver === "undefined") return;
    const measure = () => document.documentElement.style.setProperty("--result-bar-height",
      `${getComputedStyle(bar).position === "fixed" ? bar.getBoundingClientRect().height : 0}px`);
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    window.addEventListener("resize", measure);
    measure();
    return () => { observer.disconnect(); window.removeEventListener("resize", measure);
      document.documentElement.style.removeProperty("--result-bar-height"); };
  }, [pageKey]);

  return (
    <SessionDraftContext.Provider value={drafts.current}>
    <div id="app" className="app">
      <div id="app-head" className="app-head">
        {/* The wordmark is the way home, as in MONEYFLOW: a button that keeps
            the mark's own look, named for what it does. */}
        <button type="button" className="header-logo-button" aria-label="Go to home" onClick={() => setPage("home")}>
        <svg className="header-logo" viewBox="0 0 410.86 63.9" xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true" focusable="false">
          <defs>
            {LOGO_GEOMETRY}
            <filter id="logo-drop" x="-25%" y="-60%" width="150%" height="220%">
              <feGaussianBlur stdDeviation="2.3" />
            </filter>
            <filter id="logo-glow" x="-25%" y="-60%" width="150%" height="220%">
              <feGaussianBlur stdDeviation="3.1" />
            </filter>
          </defs>
          <LogoLayer className="logo-drop" filter="url(#logo-drop)" />
          <LogoLayer className="logo-glow" filter="url(#logo-glow)" />
          <LogoLayer className="logo-core" />
        </svg>
        </button>
        {/* One cluster, pinned right, grouped by REACH: undo acts on the page
            or the field you were in, the theme on the whole app. Ordering them
            that way puts the narrowest action furthest from the app-wide one.

            The theme toggle came out of the nav's bottom section, which was the
            only place in the rail holding something that did not act on where
            you are — everything else there moves you between pages. */}
        <div className="header-actions">
          <div className="hdr-group">
            <UndoButtons />
          </div>
          <span className="hdr-sep" aria-hidden="true" />
          <div className="hdr-group">
            <ThemeButton theme={theme} setTheme={setTheme} />
          </div>
        </div>
      </div>
      {offline && <p role="status" className="app-status">You’re offline. Open calculators still work; keep this window open.</p>}
      <div id="app-page" className={"app-page" + (mobileMenuOpen ? " nav-open" : "")}>
        <AppNav page={page} setPage={setPage} navOpen={navOpen} setNavOpen={setNavOpenByUser}
          mobileMenuOpen={mobileMenuOpen} setMobileMenuOpen={setMobileMenuOpen} isMobile={isMobile} />
        {/* <main>, not a div: every page needs exactly one main landmark for a
            screen reader to skip the nav with. Styling is unchanged — .page-main
            is a class and nothing selects on the tag. */}
        <main id="page-main" className="page-main"
          onClick={() => mobileMenuOpen && setMobileMenuOpen(false)}>
        {/* The epoch remounts the page when a project is opened, so it reads
            the project's drafts — and drops the old page's undo history. */}
        <ProjectContext.Provider value={pageProjects}>
        <PageErrorBoundary key={pageKey}>
        <MainPageContent page={page} setPage={setPage} sh={sh} setSh={setSh} sym={sym} setSym={setSym}
          grItems={grItems} setGrItems={setGrItems}
          panelOpen={layoutPanelsOpen} setPanelOpen={setLayoutPanelsOpen} projectsAvailable={projects.available !== false}
          projectName={pageProjects?.project?.name || ""} />
        </PageErrorBoundary>
        </ProjectContext.Provider>
        </main>
      </div>
    </div>
    </SessionDraftContext.Provider>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
