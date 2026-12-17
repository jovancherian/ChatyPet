import os
import subprocess

def register_application(app_path, app_name):

    app_path = os.path.abspath(app_path)

    if not os.path.isfile(app_path):
        raise FileNotFoundError(app_path)

    programs_dir = os.path.join(
        os.environ["APPDATA"],
        "Microsoft",
        "Windows",
        "Start Menu",
        "Programs"
    )

    os.makedirs(programs_dir, exist_ok=True)

    shortcut_path = os.path.join(
        programs_dir,
        f"{app_name}.lnk"
    )

    # Escape single quotes for PowerShell
    def ps_quote(value):
        return "'" + value.replace("'", "''") + "'"

    ps_script = f"""
    $shell = New-Object -ComObject WScript.Shell

    $shortcut = $shell.CreateShortcut({ps_quote(shortcut_path)})

    $shortcut.TargetPath = {ps_quote(app_path)}
    $shortcut.WorkingDirectory = {ps_quote(os.path.dirname(app_path))}
    $shortcut.Description = {ps_quote(app_name)}

    $shortcut.Save()
    """

    subprocess.run(
        [
            "powershell.exe",
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            ps_script
        ],
        check=True,
        capture_output=True,
        text=True
    )

    print(f"Successfully registered {app_name}!")
    print(f"Shortcut: {shortcut_path}")


if __name__ == "__main__":
    register_application(
        r"C:\Users\jovan\Documents\Codex-Chat-Stream\ChatyPet.exe",
        "ChatyPet"
    )
