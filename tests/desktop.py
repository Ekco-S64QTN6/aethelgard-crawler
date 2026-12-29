"""Start and reopen the real GTK game on a private display and storage profile."""
import os
import runpy
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def session(stage):
    import gi
    gi.require_version("Gtk", "3.0")
    gi.require_version("WebKit2", "4.1")
    from gi.repository import Gtk, Gio, GLib

    game = runpy.run_path(str(ROOT / "play.py"))
    GLib.set_prgname(game["APP_ID"])
    app = Gtk.Application(application_id=game["APP_ID"], flags=Gio.ApplicationFlags.NON_UNIQUE)
    passed = False
    # Change gold after the regular stair autosave to distinguish a close
    # save from that earlier checkpoint. The second process checks both.
    action = """
        ui.screens.create();
        document.querySelector('#panel .primary').click();
        ui.toggleMute();
        g.enterLevel(1);
        g.gold = 1175;
    """ if stage == "save" else """
        document.querySelector('.title-commands .primary').click();
    """
    script = """(() => {
        const ui = window.__aethelgard;
        if (!ui) return 'waiting';
        const g = ui.game;
    """ + action + """
        if (!ui.desktop || !ui.assets.art.creatures?.length || !ui.audio.muted ||
            g.mode !== 'dungeon' || g.L !== 1 || g.gold !== 1175 || g.party.length !== 4)
          return 'unexpected party, settings or artwork';
        window.dispatchEvent(new Event('blur'));
        return ui.screens.current === 'menu' ? 'ok' : 'failed to pause';
    })()"""

    def check(view, result):
        nonlocal passed
        try:
            status = view.evaluate_javascript_finish(result).to_string()
        except GLib.Error as err:
            status = str(err)
        if status == "waiting":
            GLib.timeout_add(80, probe, view)
            return
        print(stage, status, flush=True)
        passed = status == "ok"
        view.get_toplevel().close()

    def probe(view):
        view.evaluate_javascript(script, -1, None, None, None, check)

    def start(app):
        view = game["game_window"](app)
        GLib.timeout_add(100, probe, view)

    app.connect("activate", start)
    if app.run(["test"]) or not passed:
        raise SystemExit(f"Desktop {stage} failed")


if __name__ == "__main__":
    if os.getenv("AETHELGARD_TEST_PHASE") in ("save", "load"):
        session(os.environ["AETHELGARD_TEST_PHASE"])
    else:
        with tempfile.TemporaryDirectory() as home:
            env = dict(os.environ, HOME=home, GDK_BACKEND="x11", NO_AT_BRIDGE="1",
                       GSETTINGS_BACKEND="memory", DBUS_SESSION_BUS_ADDRESS="disabled:",
                       WEBKIT_DISABLE_DMABUF_RENDERER="1", LIBGL_ALWAYS_SOFTWARE="1")
            for key in ["CONFIG_HOME", "DATA_HOME", "CACHE_HOME", "RUNTIME_DIR"]:
                path = Path(home) / key.lower()
                path.mkdir(mode=0o700)
                env[f"XDG_{key}"] = str(path)
            for stage in ["save", "load"]:
                env["AETHELGARD_TEST_PHASE"] = stage
                subprocess.run(["xvfb-run", "-a", "--server-args=-extension GLX -screen 0 1440x900x24",
                                sys.executable, "-I", __file__], env=env, check=True, timeout=25)
