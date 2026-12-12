"""Generate the public synthetic batch in isolation, then use normal intake."""
import base64
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from .intake import run
from .documents import document

ROOT = Path(__file__).resolve().parents[1]


def generate():
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([sys.executable, ROOT / "mountain612.py"], cwd=tmp,
                       check=True, stdout=subprocess.DEVNULL)
        folder = Path(tmp) / "mountain612"
        source = folder / "applications.json"
        groups, failures = run([source], Path(tmp) / "intake")
        if failures:
            raise ValueError("Batch failed intake")
        rows = {row['id']: row for row in json.loads(source.read_text())}
        role = json.loads((folder / 'job.json').read_text())
        applications = []
        for group in groups:
            for v in group['versions']:
                row = rows[v['id']]
                attachment = folder / row['attachment'] if row.get('attachment') else None
                flags = set(v['flags'])
                if attachment and attachment.suffix != '.txt':
                    try:
                        doc = document(attachment)
                        if doc['resume'] and not row['resume']:
                            v['evidenceExcerpt'] = doc['resume'] + '\n' + v['evidenceExcerpt']
                            flags.discard('missing_cv')
                        if any(p['metadata']['manualReviewRequired'] for p in doc['_pages']):
                            flags.add('inspect_original')
                    except (ValueError, OSError, subprocess.SubprocessError):
                        flags.add('unreadable_attachment')
                original = attachment.read_bytes() if attachment else json.dumps(
                    row, indent=2, ensure_ascii=False).encode()
                applications.append(dict(
                    id=v['id'], group=group['id'], submitted=v['submitted'],
                    evidence=v['evidenceExcerpt'], flags=sorted(flags),
                    employment=row.get('employment'), claimed=v['statedBackendExperienceMonths'],
                    calculated=v['calculatedMonths'], years=v['experienceClaimYears'],
                    salary=v['salaryBand'], preference=v['preference'],
                    copied=role['keywords'] in row['resume'],
                    ext=attachment.suffix if attachment else '.txt',
                    original=base64.b64encode(original).decode()))
        if len(applications) != 612:
            raise ValueError("Incomplete batch")
        return dict(role=role, applications=applications)


if __name__ == '__main__':
    Path(sys.argv[1]).write_text(json.dumps(generate(), ensure_ascii=False))
