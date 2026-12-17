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

    ps_script = """
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($args[0])
    $shortcut.TargetPath = $args[1]
    $shortcut.WorkingDirectory = Split-Path $args[1]
    $shortcut.Description = $args[2]
    $shortcut.Save()
    """

    subprocess.run(
        [
            "powershell",
            "-NoProfile",
            "-Command",
            ps_script,
            shortcut_path,
            app_path,
            app_name
        ],
        check=True
    )

    print(f"{app_name} registered successfully!")


register_application(
    r"C:\Users\jovan\Documents\Codex-Chat-Stream\ChatyPet.exe",
    "ChatyPet"
)
