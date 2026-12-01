import zipfile
import os
from pathlib import Path

def build_addon(output_path=None):
    project_dir = Path(__file__).resolve().parents[1]
    output_zip = Path(output_path) if output_path else project_dir / "ankicity.ankiaddon"
    output_zip.parent.mkdir(parents=True, exist_ok=True)
    
    # Write a temporary archive, then replace only the requested output on success.
    temporary_zip = output_zip.with_suffix(".ankiaddon.tmp")
        
    print(f"Creating new addon package at {output_zip}...")
    
    # List of allowed files and directories
    allowed_root_files = [
        "__init__.py",
        "webview.py",
        "engine.py",
        "gameplay.py",
        "db.py",
        "exporter.py",
        "manifest.json",
        "config.json",
        "patch_notes.md"
    ]
    allowed_dirs = [
        "web"
    ]
    
    with zipfile.ZipFile(temporary_zip, "w", zipfile.ZIP_DEFLATED) as zipf:
        # Add root level files
        for f_name in allowed_root_files:
            file_path = project_dir / f_name
            if file_path.exists():
                zipf.write(file_path, arcname=f_name)
                print(f"Added file: {f_name}")
                
        # Add directories recursively
        for d_name in allowed_dirs:
            dir_path = project_dir / d_name
            for root, dirs, files in os.walk(dir_path):
                for file in files:
                    # Exclude temp files and DS_Store
                    if file.startswith(".") or file == ".DS_Store":
                        continue
                    full_path = Path(root) / file
                    rel_path = full_path.relative_to(project_dir)
                    zipf.write(full_path, arcname=rel_path)
                    
    temporary_zip.replace(output_zip)
    print(f"Successfully created {output_zip} (Size: {output_zip.stat().st_size} bytes)")

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Package Ankicity without user metadata or source prototypes.")
    parser.add_argument("--output", type=Path, help="Optional output archive; defaults to ankicity.ankiaddon")
    build_addon(parser.parse_args().output)
