#!/usr/bin/python3 -I
"""Run the game in a standalone Linux window using GTK and WebKitGTK."""
import os
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent
ICON = ROOT / "assets/art/helmet.png"
TITLE = "Aethelgard Crawler"
APP_ID = "io.github.aethelgard.Crawler"
HOME = "aethelgard://game/index.html"
TYPES = {
    ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml",
    ".png": "image/png", ".webp": "image/webp", ".wav": "audio/wav",
}


def game_file(uri):
    """Only expose game resources to the web view, including after symlink resolution."""
    url = urlsplit(uri)
    if url.scheme != "aethelgard" or url.netloc != "game":
        raise ValueError("Unknown game address")
    path = (ROOT / unquote(url.path).removeprefix("/")).resolve()
    rel = path.relative_to(ROOT)
    if rel.name and (rel == Path("index.html") or rel.parts[0] in ("assets", "data", "src")):
        return path, TYPES[path.suffix]
    raise ValueError("Unknown game resource")


def game_window(app):
    from gi.repository import Gtk, Gdk, Gio, GLib, WebKit2

    def resource(request):
        try:
            path, mime = game_file(request.get_uri())
            stream = Gio.File.new_for_path(str(path)).read()
            request.finish(stream, path.stat().st_size, mime)
        except (KeyError, OSError, ValueError, GLib.Error):
            # The classic manifest is optional.
            request.finish_error(GLib.Error.new_literal(Gio.io_error_quark(), "Unavailable", Gio.IOErrorEnum.NOT_FOUND))

    def navigation(_view, decision, kind):
        if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION:
            uri = decision.get_navigation_action().get_request().get_uri()
            if uri != HOME and not uri.startswith("blob:aethelgard://game/"):
                decision.ignore()
                return True
        return False

    def choose_export(download, _name):
        dialog = Gtk.FileChooserDialog(title="Export party", transient_for=win,
                                       action=Gtk.FileChooserAction.SAVE)
        dialog.add_buttons("Cancel", Gtk.ResponseType.CANCEL, "Save", Gtk.ResponseType.ACCEPT)
        dialog.set_current_name("aethelgard-save.json")
        dialog.set_do_overwrite_confirmation(True)
        if dialog.run() == Gtk.ResponseType.ACCEPT:
            download.set_allow_overwrite(True)
            download.set_destination(dialog.get_uri())
        else:
            download.cancel()
        dialog.destroy()
        return True

    def keys(_, event):
        if event.keyval == Gdk.KEY_q and event.state & Gdk.ModifierType.CONTROL_MASK:
            win.close()
            return True
        if event.keyval == Gdk.KEY_F11 or (event.keyval == Gdk.KEY_Return and event.state & Gdk.ModifierType.MOD1_MASK):
            if win.get_window().get_state() & Gdk.WindowState.FULLSCREEN:
                win.unfullscreen()
            else:
                win.fullscreen()
            return True
        return False

    def saved(view, result):
        nonlocal closing
        try:
            ok = view.evaluate_javascript_finish(result).to_boolean()
        except GLib.Error:
            ok = False
        if not ok:
            dialog = Gtk.MessageDialog(transient_for=win, modal=True, message_type=Gtk.MessageType.WARNING,
                                       text="Could not save your party. Quit anyway?")
            dialog.add_buttons("Keep playing", Gtk.ResponseType.CANCEL, "Quit", Gtk.ResponseType.ACCEPT)
            answer = dialog.run()
            dialog.destroy()
            if answer != Gtk.ResponseType.ACCEPT:
                closing = False
                return
        win.destroy()

    def on_close(*_args):
        nonlocal closing
        if not closing:
            closing = True
            view.evaluate_javascript("window.__aethelgard?.saveOnClose() ?? true", -1, None, None, None, saved)
        return True

    closing = False
    win = Gtk.ApplicationWindow(application=app, title=TITLE)
    display = win.get_display()
    area = (display.get_primary_monitor() or display.get_monitor(0)).get_workarea()
    win.set_default_size(min(1600, int(area.width * .92)), min(1000, int(area.height * .9)))
    win.set_position(Gtk.WindowPosition.CENTER)
    win.set_icon_from_file(str(ICON))
    # A stable origin keeps the same local save across launches, without a web server.
    context = WebKit2.WebContext.new()
    context.register_uri_scheme("aethelgard", resource)
    security = context.get_security_manager()
    security.register_uri_scheme_as_secure("aethelgard")
    security.register_uri_scheme_as_cors_enabled("aethelgard")
    handle = context.connect("download-started", lambda _, dl: dl.connect("decide-destination", choose_export))
    # Drop the Python callback before WebKit tears down its native objects.
    win.connect("destroy", lambda _: context.disconnect(handle))
    view = WebKit2.WebView.new_with_context(context)
    view.get_settings().set_enable_webaudio(True)
    view.connect("context-menu", lambda *_args: True)
    view.connect("decide-policy", navigation)
    view.connect("web-process-terminated", lambda *_args: view.reload())
    view.connect("key-press-event", keys)
    win.connect("delete-event", on_close)
    win.add(view)
    view.load_uri(HOME)
    win.show_all()
    view.grab_focus()
    return view


def run():
    try:
        import gi
        gi.require_version("Gtk", "3.0")
        gi.require_version("WebKit2", "4.1")
        from gi.repository import Gtk, Gdk, GLib
    except (ImportError, ValueError) as error:
        sys.exit(f"{error}\nInstall Python GObject, GTK 3 and WebKitGTK 4.1 for desktop play.")

    GLib.set_prgname(APP_ID)
    Gdk.set_program_class(APP_ID)
    GLib.set_application_name(TITLE)

    def activate(app):
        if app.get_active_window():
            app.get_active_window().present()
        else:
            game_window(app)

    app = Gtk.Application(application_id=APP_ID)
    app.connect("activate", activate)
    return app.run([APP_ID])


def install():
    apps = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share") / "applications"
    apps.mkdir(parents=True, exist_ok=True)
    entry = apps / f"{APP_ID}.desktop"
    script = str(ROOT / "play.py").replace("%", "%%")
    for char in ('\\', '"', '$', '`'):
        script = script.replace(char, '\\' + char)
    script = script.replace('\\', '\\\\')
    entry.write_text(f"""[Desktop Entry]
Type=Application
Name={TITLE}
Comment=Lead a party from Oakhaven into the Ironvein Deep
Exec=/usr/bin/python3 -I "{script}"
Icon={ICON}
Terminal=false
Categories=Game;RolePlaying;
StartupWMClass={APP_ID}
""")
    print(f"Installed {entry}")
    try:
        folder = subprocess.check_output(["xdg-user-dir", "DESKTOP"], text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        folder = ""
    desktop = Path(folder) if folder else Path.home() / "Desktop"
    desktop.mkdir(parents=True, exist_ok=True)
    shortcut = desktop / f"{TITLE}.desktop"
    if shortcut.is_symlink() or (shortcut.exists() and f"StartupWMClass={APP_ID}" not in shortcut.read_text()):
        sys.exit(f"Existing shortcut left unchanged at {shortcut}")
    shortcut.write_text(entry.read_text())
    shortcut.chmod(0o755)
    print(f"Installed {shortcut}")


if __name__ == "__main__":
    if sys.argv[1:] == ["--install"]:
        install()
    elif sys.argv[1:] == ["--window"] or not os.environ.get("WAYLAND_DISPLAY") or os.environ.get("WEBKIT_DISABLE_DMABUF_RENDERER"):
        sys.exit(run())
    else:
        # On some Wayland/NVIDIA combinations the GPU process fails on startup.
        started = time.monotonic()
        code = subprocess.call([sys.executable, "-I", __file__, "--window"])
        if (code < 0 or code == 1) and time.monotonic() - started < 15:
            os.environ["WEBKIT_DISABLE_DMABUF_RENDERER"] = "1"
            sys.exit(run())
        sys.exit(code)
