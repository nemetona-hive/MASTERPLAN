import { React } from "./react-globals.js";
import {
  createAutosaver, createProject, deleteProject, lastProject, listProjects,
  probeProjects, readProject, rememberProject, renameProject, saveProject, takeLegacyLastProject
} from "./utils/projects.js";
import { PROJECT_PAGES, isViewDraft, pageApp, pageDrafts, pageOfApp, pageOfDraft, splitLegacyProject } from "./utils/project-pages.js";

/**
 * Projects for App.jsx, one set per page.
 *
 * Every page has its own projects and its own open one: a Gypsum job and a
 * Concrete pour are opened, saved and closed independently, and opening one
 * never touches another page's values. A page's project holds only what
 * `src/utils/project-pages.js` says that page owns.
 *
 * `drafts` is the DraftStore every page writes to; `appState` is what App
 * holds itself ({ sh, sym, grItems }), and `applyAppState(page, app)` puts one
 * page's share back. Opening a project bumps that page's epoch, which App adds
 * to the routed page's key, so the page remounts and reads the new drafts. A
 * remount also clears undo: the page's history unregisters on unmount, and
 * field undo belongs to DOM nodes that are gone.
 *
 * `available` is null until the server answers, then true, or false when there
 * is none: at once on GitHub Pages, and when the request fails under the
 * static server the browser checks use.
 */
export function useProjects({ drafts, appState, applyAppState, appDefaults = {} }) {
  const [available, setAvailable] = React.useState(() => typeof canSaveStaticDefaults !== "undefined" && !canSaveStaticDefaults() ? false : null);
  const [projects, setProjects] = React.useState([]);
  const [open, setOpen] = React.useState({});        // page → { id, name }
  const [errors, setErrors] = React.useState({});    // page → message
  const [epochs, setEpochs] = React.useState({});    // page → number

  // Always the current values, for an autosaver to read when it fires.
  const current = React.useRef({});
  current.current = { open, appState };

  const snapshot = page => ({ page, drafts: pageDrafts(drafts, page), app: pageApp(current.current.appState, page) });
  const body = page => {
    const project = current.current.open[page];
    return project ? { name: project.name, ...snapshot(page) } : null;
  };
  const setError = (page, err) => setErrors(all => {
    const message = err ? err.message || String(err) : "";
    if ((all[page] || "") === message) return all;
    const next = { ...all };
    if (message) next[page] = message; else delete next[page];
    return next;
  });
  /* `open` is read by savers between renders, so it is written to the ref
     at once as well as to state. */
  const setOpenProject = (page, project) => {
    const next = { ...current.current.open };
    if (project) next[page] = project; else delete next[page];
    current.current.open = next;
    setOpen(next);
  };

  /* One autosaver per page, made on first use. `seen` is each open project's
     saved time as this window knows it (see onFocus). */
  const seen = React.useRef({});
  const savers = React.useRef({});
  const saverFor = page => {
    if (!savers.current[page]) {
      savers.current[page] = createAutosaver({
        read: () => body(page),
        save: async next => { seen.current[page] = (await saveProject(current.current.open[page].id, next))?.savedAt; },
        onStatus: err => setError(page, err)
      });
    }
    return savers.current[page];
  };
  React.useEffect(() => () => { for (const saver of Object.values(savers.current)) saver.stop(); }, []);

  /* Save now, or say why not. Opening, closing and creating all replace what
     is on screen, so none may go on past a save that failed. A project whose
     file is gone (404) has nowhere to be saved: that one may be left. */
  const flush = async page => {
    let failed = null;
    await saverFor(page).flush({ onError: err => { failed = err; } });
    if (failed && failed.status !== 404) throw failed;
  };

  const refresh = React.useCallback(async () => {
    try { setProjects(await listProjects()); } catch { /* the dialog says so on its next action */ }
  }, []);

  const load = async (page, id, { ifSaved = false } = {}) => {
    const doc = await readProject(id);
    if (ifSaved && (current.current.open[page]?.id !== id || saverFor(page).unsaved())) return;
    const own = pageDrafts(doc.drafts, page);
    const app = pageApp(doc.app, page);
    drafts.replaceWhere(key => pageOfDraft(key) === page, own);
    applyAppState(page, app);
    const project = { id: doc.id || id, name: doc.name || id };
    setOpenProject(page, project);
    seen.current[page] = doc.savedAt;
    saverFor(page).markSaved({ name: project.name, page, drafts: own, app });
    setError(page, null);
    setEpochs(all => ({ ...all, [page]: (all[page] || 0) + 1 }));
    rememberProject(page, project.id);
  };

  /* A project from before projects were per page held every page. Split it
     into one per page with something in it, under the same name, then move
     the original to the trash, where it can still be recovered. If the
     browser had it open, each part opens on its own page. */
  const migrate = async list => {
    const legacy = list.filter(p => !p.page && !p.unreadable);
    if (!legacy.length) return list;
    const wasOpen = takeLegacyLastProject();
    for (const old of legacy) {
      try {
        const doc = await readProject(old.id);
        for (const part of splitLegacyProject(doc, appDefaults)) {
          const made = await createProject({ name: doc.name || old.name, ...part });
          /* A dev server started before projects were per page drops `page`,
             and every part would come back as another old project. Stop,
             and keep the original, until the server is restarted. */
          if (made.page !== part.page) {
            await deleteProject(made.id);
            throw new Error("The local server needs a restart to keep projects per page");
          }
          if (wasOpen === old.id) rememberProject(part.page, made.id);
        }
        await deleteProject(old.id);
      } catch { /* left as it was; it is tried again on the next load */ }
    }
    return listProjects();
  };

  // Is there a server? Then carry old projects over, and reopen each page's last.
  React.useEffect(() => {
    let live = true;
    probeProjects().then(async found => {
      if (!live) return;
      setAvailable(Boolean(found));
      if (!found) return;
      let list = found;
      try { list = await migrate(found); } catch { /* keep what was listed */ }
      if (!live) return;
      setProjects(list);
      for (const page of Object.keys(PROJECT_PAGES)) {
        const last = lastProject(page);
        if (last && list.some(p => p.id === last && p.page === page && !p.unreadable)) {
          /* Forgotten only when its file is gone or unreadable. A read cut
             off (a second reload, a restarting server) says nothing about it. */
          try { await load(page, last); }
          catch (err) { if (err.status === 404 || err.status === 422) rememberProject(page, null); }
        }
      }
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autosave the page whose state changed, and only that page.
  React.useEffect(() => drafts.subscribe(key => {
    const page = pageOfDraft(key);
    if (page && current.current.open[page]) saverFor(page).schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [drafts]);
  const scheduleIfOpen = page => { if (current.current.open[page]) saverFor(page).schedule(); };
  const [shPage, symPage, grPage] = ["sh", "sym", "grItems"].map(pageOfApp);
  /* eslint-disable react-hooks/exhaustive-deps */
  React.useEffect(() => scheduleIfOpen(shPage), [appState.sh, open[shPage]]);
  React.useEffect(() => scheduleIfOpen(symPage), [appState.sym, open[symPage]]);
  React.useEffect(() => scheduleIfOpen(grPage), [appState.grItems, open[grPage]]);
  /* eslint-enable react-hooks/exhaustive-deps */

  /* Two windows can have one project open, and each saves all of it, so the
     one left behind would put its old values back with its next edit. Coming
     back to a window reopens any project saved since from another one, unless
     this window still has an edit of its own to save. */
  React.useEffect(() => {
    const onFocus = async () => {
      if (!Object.keys(current.current.open).length) return;
      let list;
      try { list = await listProjects(); } catch { return; }
      for (const [page, { id }] of Object.entries(current.current.open)) {
        const saved = list.find(p => p.id === id)?.savedAt;
        if (saved && saved > (seen.current[page] || "") && !saverFor(page).unsaved()) {
          try { await load(page, id, { ifSaved: true }); } catch { /* kept as it is */ }
        }
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Leaving the page: save what each debounce was still holding, and only
     that. A project's saved time means its last EDIT (the user's call,
     2026-11-10); re-saving every open project on every reload moved it, and
     the list's "most recently saved" order with it, with nothing changed.
     `keepalive` lets the requests outlive the page; it is capped at 64 KiB in
     total, which a few pages of typed numbers are far under. */
  React.useEffect(() => {
    const onHide = () => {
      for (const [page, project] of Object.entries(current.current.open)) {
        const next = saverFor(page).unsaved();
        if (!next) continue;
        try {
          fetch(`/api/projects/${encodeURIComponent(project.id)}`, {
            method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" },
            body: JSON.stringify(next)
          }).catch(() => {});
        } catch { /* nothing more can be done on the way out */ }
      }
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Back to what a fresh load shows: none of this page's drafts (view
     settings too), its share of App's state at the defaults, and a remount
     (its epoch), which also drops undo. Every other page is left alone. */
  const clearPage = page => {
    drafts.replaceWhere(key => pageOfDraft(key) === page, {});
    applyAppState(page, pageApp(appDefaults, page));
    setEpochs(all => ({ ...all, [page]: (all[page] || 0) + 1 }));
  };

  /** The project controls for one page. */
  const forPage = page => ({
    page,
    available: available && Boolean(PROJECT_PAGES[page]),
    // This page's projects, plus any file that cannot be read, so it can be deleted.
    projects: projects.filter(p => p.page === page || p.unreadable),
    project: open[page] || null,
    saveError: errors[page] || "",
    /* Would replacing this page lose work? Asked at the click, not the
       render, so it is never stale. A draft counts only once it has been
       edited: every page writes its starting values on mount, so "has a
       draft" was true of a page nobody had touched. A view setting (a
       folded card) is not work, and does not count. */
    scratchHasValues: () => drafts.hasEdits(key => pageOfDraft(key) === page && !isViewDraft(key))
      || Object.entries(pageApp(current.current.appState, page)).some(([key, value]) => JSON.stringify(value) !== JSON.stringify(appDefaults[key])),
    refresh,
    /* A new project starts blank (`clearPage`). The open project is saved
       first. */
    async create(name) {
      await flush(page);
      const blank = { page, drafts: {}, app: pageApp(appDefaults, page) };
      const doc = await createProject({ name, ...blank });
      clearPage(page);
      setOpenProject(page, { id: doc.id, name: doc.name });
      seen.current[page] = doc.savedAt;
      saverFor(page).markSaved({ name: doc.name, ...blank });
      setError(page, null);
      rememberProject(page, doc.id);
      await refresh();
    },
    async open(id) {
      await flush(page);
      await load(page, id);
      await refresh();
    },
    /* Closing saves the project, then leaves the page as a reload with no
       project open would: blank, at the defaults, remounted. Leaving the
       closed project's values on screen read as if it were still open. */
    async close() {
      await flush(page);
      setOpenProject(page, null);
      clearPage(page);
      setError(page, null);
      rememberProject(page, null);
    },
    /* The open project is renamed through its own autosave: a separate
       request could race a save still carrying the old name and lose. Any
       other project is renamed on the server, which keeps its values. */
    async rename(id, name) {
      const clean = String(name || "").trim().replace(/\s+/g, " ");
      if (!clean) throw new Error("Give the project a name");
      if (current.current.open[page]?.id === id) {
        const saver = saverFor(page);
        await saver.flush();
        const before = current.current.open[page];
        setOpenProject(page, { id, name: clean });
        let failed = null;
        await saver.flush({ onError: err => { failed = err; } });
        if (failed) {
          // Back to the name on disk, so the section does not claim one it lacks.
          setOpenProject(page, before);
          throw failed;
        }
      } else {
        await renameProject(id, clean);
      }
      await refresh();
    },
    async remove(id) {
      if (current.current.open[page]?.id === id) {
        // Now, not on the next render: a save due in the next 800 ms must not
        // PUT to a file that is about to move to the trash.
        setOpenProject(page, null);
        rememberProject(page, null);
        setError(page, null);
        // Closed by deleting it, so the page clears as Close does.
        clearPage(page);
      }
      await deleteProject(id);
      await refresh();
    }
  });

  return { available, epochs, open, forPage };
}
