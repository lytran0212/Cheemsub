import os
import shutil
import json
from aqt import gui_hooks, mw
from aqt.editor import Editor
from aqt.utils import showInfo

# ==== Load config ====
addon_dir = os.path.dirname(__file__)
config_file = os.path.join(addon_dir, "config.json")

default_config = {
    "download_dir": "D:\\download",
    "field_name": "video",
    "allowed_extensions": [".mp4", ".webm", ".mkv", ".mp3", ".m4a", ".wav"],
    "max_age_minutes": 30,
    "filename_prefix": ""
}

if os.path.exists(config_file):
    with open(config_file, "r", encoding="utf-8") as f:
        try:
            config = json.load(f)
        except json.JSONDecodeError:
            config = default_config
else:
    config = default_config

VIDEO_SOURCE_DIR = config.get("download_dir", default_config["download_dir"])
FIELD_NAME = config.get("field_name", default_config["field_name"])
ALLOWED_EXTS = tuple(config.get("allowed_extensions", default_config["allowed_extensions"]))


def get_latest_video():
    """Tìm file video mới nhất trong VIDEO_SOURCE_DIR"""
    if not os.path.exists(VIDEO_SOURCE_DIR):
        return None
    videos = [
        os.path.join(VIDEO_SOURCE_DIR, f)
        for f in os.listdir(VIDEO_SOURCE_DIR)
        if f.lower().endswith(ALLOWED_EXTS)
    ]
    if not videos:
        return None
    return max(videos, key=os.path.getctime)


def on_add_video(editor: Editor):
    latest = get_latest_video()
    if not latest:
        showInfo(f"❌ Không tìm thấy file media nào trong {VIDEO_SOURCE_DIR}!")
        return

    # Copy file vào media của Anki
    media_dir = mw.col.media.dir()
    filename = os.path.basename(latest)
    dest = os.path.join(media_dir, filename)
    if not os.path.exists(dest):
        shutil.copy(latest, dest)

    note = editor.note

    # Ưu tiên field từ config
    if FIELD_NAME in note:
        target_field = FIELD_NAME
    else:
        # fallback: field đang focus
        if editor.currentField is not None:
            field_names = list(note.keys())
            target_field = field_names[editor.currentField]
        else:
            showInfo(f"⚠️ Thẻ này không có field '{FIELD_NAME}' và cũng không có field nào đang focus.")
            return

    # Ghi nội dung vào field đích (overwrite)
    note[target_field] = f"[sound:{filename}]"
    editor.set_note(note)
    editor.loadNote()
    showInfo(f"✅ Đã chèn vào field '{target_field}': {filename}")


def add_video_button(buttons, editor: Editor):
    btn = editor.addButton(
        icon=None,
        cmd="insert_video",
        label="📹",
        tip=f"Thêm media mới nhất vào field '{FIELD_NAME}' (hoặc field đang focus nếu không có)",
        func=lambda e=editor: on_add_video(e),
    )
    buttons.append(btn)
    return buttons


gui_hooks.editor_did_init_buttons.append(add_video_button)
