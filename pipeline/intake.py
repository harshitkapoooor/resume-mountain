import argparse
import csv
import hashlib
import json
import re
import sqlite3
import subprocess
from datetime import date
from decimal import Decimal
from math import isfinite
from pathlib import Path

if __package__:
    from .documents import FORMATS, document, quality
else:
    from documents import FORMATS, document, quality

ROOT = Path(__file__).resolve().parent
SKILLS = ['Spring Boot', 'Java', 'Kotlin', 'Go', 'Postgres', 'PostgreSQL', 'Kafka', 'Python', 'SQL', 'Redis', 'Node.js', 'Docker']
MONTH = r'\d{4}-(?:0[1-9]|1[0-2])'


def experience(periods):
    months = set()
    for start, end in periods:
        if end.lower() == 'present':
            end = date.today().strftime('%Y-%m')
        first, last = [int(s[:4])*12 + int(s[5:]) for s in (start, end)]
        if last < first:
            raise ValueError('reversed employment dates')
        months.update(range(first, last + 1))
    return len(months) if months else None


def rows(path):
    if path.suffix.lower() in FORMATS:
        yield document(path)
    elif path.suffix.lower() == '.txt':
        yield {'resume': path.read_text(encoding='utf-8')}
    elif path.suffix.lower() == '.csv':
        with path.open(encoding='utf-8-sig', newline='') as stream:
            yield from csv.DictReader(stream, strict=True)
    elif path.suffix.lower() == '.json':
        data = json.loads(path.read_text(encoding='utf-8-sig'))
        yield from data if isinstance(data, list) else [data]
    else:
        raise ValueError('unsupported file format')


def extract(row, low, high):
    if not isinstance(row, dict) or None in row:
        raise ValueError('invalid row')
    def field(key):
        value = row.get(key)
        return '' if value is None else str(value).strip()

    resume = field('resume') or field('evidenceExcerpt')
    submitted = field('submitted') or field('submissionDate')
    if submitted:
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', submitted):
            raise ValueError('invalid submission date')
        date.fromisoformat(submitted)
    pages = [p['metadata'] for p in row.get('_pages', [])]
    flags = []
    if pages:
        if any(p['manualReviewRequired'] for p in pages):
            flags.extend(['uncertain_extraction', 'manual_review'])
            if field('source') == 'pdf':
                flags.append('check_pdf')
    else:
        if not resume:
            flags.append('missing_cv')
        # Inline statements can be brief. Only document text layers require length checks.
        issues = quality(resume)
        if field('source') != 'pdf':
            issues = [issue for issue in issues if issue not in ('short_text', 'empty')]
        if issues:
            flags.append('check_pdf')
            resume = ''
    evidence = [{'source': key, 'text': value} for key, value in
                [('resume', resume), ('cover', field('cover')), ('application', field('application'))] if value]
    text = '\n'.join(item['text'] for item in evidence)
    if not text and 'manual_review' not in flags:
        flags.append('manual_review')
    skills = [skill for skill in SKILLS if re.search(r'(?<!\w)' + re.escape(skill) + r'(?!\w)', text, re.I)]
    periods = re.findall(fr'\b({MONTH})\s*(?:to|–|-)\s*({MONTH}|present)\b', field('employment') or text, re.I)
    calculated = experience(periods)
    explicit = field('statedBackendExperienceMonths')
    years = re.search(r'\b(\d+(?:\.\d+)?)\s+years? (?:of )?backend\b', text, re.I)
    stated = int(explicit) if explicit else round(float(years[1])*12) if years else None
    if stated is not None and stated < 0:
        raise ValueError('negative duration')
    if stated is None and calculated is None:
        flags.append('unknown_experience')
    salary = re.search(r'expected (?:ctc|salary)\s*:?\s*₹?\s*(\d+(?:\.\d+)?)\s*LPA\b', text, re.I)
    amount = field('expectedLpa') or (salary[1] if salary else '')
    if amount and not re.fullmatch(r'\d+(?:\.\d+)?', amount):
        raise ValueError('invalid expectedLpa')
    pay = float(amount) if amount else None
    if pay is not None and not isfinite(pay):
        raise ValueError('invalid expectedLpa')
    status = 'unknown' if pay is None else 'below' if pay < low else 'above' if pay > high else 'within'
    boundary = low if status == 'below' else high if status == 'above' else None
    difference = None if pay is None else 0 if boundary is None else float(
        abs(Decimal(str(pay)) - Decimal(str(boundary))))
    comparison = dict(minimumLpa=low, maximumLpa=high, currency='INR', expectedCtcLpa=pay,
                      boundaryLpa=boundary, differenceLpa=difference, status=status)
    phone = re.sub(r'\D', '', field('phone'))
    if len(phone) == 12 and phone.startswith('91'):
        phone = phone[2:]
    email = field('email').lower()
    if not email:
        match = re.search(r'[\w.+-]+@[\w.-]+\.\w+', text)
        email = match[0].lower() if match else ''
    keys = [field('id'), email, phone if len(phone) >= 10 else '']
    links = [hashlib.sha256(f'{i}-{key}'.encode()).hexdigest() for i, key in enumerate(keys) if key]
    total = float(field('experienceClaimYears')) if field('experienceClaimYears') else None
    if total is not None:
        if not 0 <= total <= 120:
            raise ValueError('invalid experience claim')
        if 'unknown_experience' in flags:
            flags.remove('unknown_experience')
    return dict(id=field('id'), submitted=submitted or None, extractionPages=pages,
                skills=skills, statedBackendExperienceMonths=stated, experienceClaimYears=total,
                calculatedMonths=calculated, evidenceExcerpt=text, evidence=evidence,
                expectedLpa=pay, salaryBand=status, salaryComparison=comparison,
                attachmentReferenced=bool(field('attachment') or field('file')),
                preference=field('preference') or None,
                flags=flags, links=links)


def group(records):
    groups = []
    for record in records:
        matches = [g for g in groups if g[0].intersection(record['links'])]
        links = set(record.pop('links'))
        versions = [record]
        for old in matches:
            groups.remove(old)
            links.update(old[0])
            versions.extend(old[1])
        groups.append((links, versions))
    for _, versions in groups:
        versions.reverse()
        first = versions[0]
        flags = set(flag for v in versions for flag in v['flags'])
        if len(versions) > 1:
            flags.add('possible_duplicate')
        claims = {v['statedBackendExperienceMonths'] for v in versions} - {None}
        totals = {v['experienceClaimYears'] for v in versions} - {None}
        if len(claims) > 1 or len(totals) > 1:
            flags.add('conflicting_experience')
        yield dict(id=first['id'], versions=versions, flags=sorted(flags),
                   skills=sorted(set(s for v in versions for s in v['skills'])),
                   statedBackendExperienceMonths=next(iter(claims)) if len(claims)==1 else None,
                   evidenceExcerpt='\n'.join(v['evidenceExcerpt'] for v in versions))


def run(files, output, low=18, high=24):
    if not 0 <= low <= high or not isfinite(high):
        raise ValueError('invalid salary band')
    output.mkdir(parents=True, exist_ok=True)
    failures = []
    db = sqlite3.connect(output/'applications.db', timeout=30)
    try:
        with db:
            db.execute('CREATE TABLE IF NOT EXISTS submissions (key TEXT PRIMARY KEY, data TEXT)')
            for path in files:
                index = 0
                try:
                    for index, row in enumerate(rows(path), 1):
                        try:
                            if path.suffix.lower() not in FORMATS and isinstance(row, dict):
                                if '_pages' in row or '_documentDigest' in row:
                                    raise ValueError('reserved document metadata')
                            extract(row, low, high)
                            data = json.dumps(row, sort_keys=True)
                            # Recognition timing and OCR output must not change document identity.
                            if '_documentDigest' in row:
                                identity = json.dumps([row['file'], row['_documentDigest']])
                                key = hashlib.sha256(identity.encode()).hexdigest()
                                db.execute('INSERT INTO submissions VALUES (?,?) ON CONFLICT(key) '
                                           'DO UPDATE SET data=excluded.data', (key, data))
                            else:
                                key = hashlib.sha256(data.encode()).hexdigest()
                                db.execute('INSERT OR IGNORE INTO submissions VALUES (?,?)', (key, data))
                        except (TypeError, ValueError, OverflowError) as exc:
                            failures.append([path.name, index, str(exc)])
                except (OSError, TypeError, KeyError, OverflowError, csv.Error, ValueError, subprocess.SubprocessError) as exc:
                    failures.append([path.name, index+1, str(exc)])
            records = []
            for position, (key, data) in enumerate(db.execute(
                    'SELECT key,data FROM submissions ORDER BY rowid'), 1):
                try:
                    item = extract(json.loads(data), low, high)
                except (TypeError, KeyError, ValueError, OverflowError):
                    failures.append(['stored submission', position, 'invalid stored submission'])
                    continue
                for page in item['extractionPages']:
                    page['sourceRef'] = 'doc-' + key[:16]
                item['id'] = item['id'] or 'A-'+key[:16]
                records.append(item)
            candidates = sorted(group(records), key=lambda c: c['id'])
            for name, payload in [('records', candidates), ('failures', failures)]:
                tmp = output/(name+'.tmp')
                tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf-8')
                tmp.replace(output/(name+'.json'))
            with (output/'report.csv').open('w', newline='', encoding='utf-8-sig') as stream:
                writer = csv.writer(stream)
                writer.writerow(['Candidate ID','Versions','Skill mentions','Flags','Expected CTC vs band'])
                for c in candidates:
                    label = c['id']
                    if label.startswith(('=', '+', '-', '@')):
                        label = "'" + label
                    writer.writerow([label,len(c['versions']),', '.join(c['skills']),', '.join(c['flags']),
                                     ', '.join(v['salaryBand'] for v in c['versions'])])
    finally:
        db.close()
    print(f'{len(records)} stored submissions | {len(candidates)} review groups | {len(failures)} failures this run')
    return candidates, failures


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('files', nargs='*', type=Path)
    parser.add_argument('--out', type=Path, default=ROOT/'local')
    parser.add_argument('--band', nargs=2, type=float, default=[18,24])
    args = parser.parse_args()
    run(args.files or [ROOT/'sample.json'], args.out, *args.band)
