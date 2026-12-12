"""Bounded local page extraction. Raw attempts stay in the private intake store."""
import csv
import hashlib
import io
import math
import os
import re
import struct
import subprocess
import time
import unicodedata
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory, TemporaryFile

FORMATS = {'.pdf', '.png', '.jpg', '.jpeg'}
MAX_BYTES = 20 * 1024 * 1024
MAX_PAGES = 25
MAX_PIXELS = 25_000_000
MAX_OUTPUT = 4 * 1024 * 1024
OCR_SECONDS = 25
DOCUMENT_SECONDS = 120
MIN_CONFIDENCE = 70


class DocumentError(ValueError):
    """Fixed, non-identifying failure codes."""


def quality(text):
    visible = ''.join(text.split())
    if not visible:
        return ['empty']
    issues = []
    if len(visible) < 24:
        issues.append('short_text')
    if any(c == '\ufffd' or unicodedata.category(c) in ('Cc', 'Cs', 'Co', 'Cn')
           for c in visible):
        issues.append('invalid_unicode')
    letters = sum(c.isalpha() for c in visible)
    if letters / len(visible) < .45 or (len(visible) >= 8 and
            Counter(visible).most_common(1)[0][1] / len(visible) > .45):
        issues.append('abnormal_distribution')
    words = re.findall(r'[^\W\d_]+', text)
    # Tiny tokens or a run of short fragments alongside split numbers.
    if len(words) >= 6 and (sum(len(w) <= 2 for w in words) >= len(words) * .55 or
            (len(words) >= 8 and sum(len(w) <= 3 for w in words) >= len(words) * .85) or
            # A split year surrounded by small chunks often survives high-confidence OCR.
            (sum(len(w) <= 4 for w in words) >= len(words) * .4
             and re.search(r'\b(?:19|20)[ \t]+\d\d\b', text))):
        issues.append('fragmented_words')
    if (not letters or (len(visible) >= 16 and len(set(visible.casefold())) < 5)
            or any(len(w) > 60 and w.isascii() for w in words)):
        issues.append('unreadable')
    return issues


def command(args, deadline, *, data=None):
    ocr = args[0] == 'tesseract'
    budget = min(OCR_SECONDS if ocr else 15, deadline - time.monotonic())
    if budget <= 0:
        raise DocumentError('document_timeout')
    with TemporaryFile() as out, TemporaryFile() as err:
        try:
            proc = subprocess.run(args, input=data, stdout=out, stderr=err, timeout=budget,
                                  env={**os.environ, 'LC_ALL': 'C', 'OMP_THREAD_LIMIT': '1'})
        except FileNotFoundError:
            raise DocumentError('ocr_unavailable' if ocr else 'poppler_unavailable') from None
        except subprocess.TimeoutExpired:
            raise DocumentError('ocr_timeout' if ocr else 'document_timeout') from None
        err.seek(0)
        message = err.read(4096).lower()
        if proc.returncode:
            if b'password' in message:
                raise DocumentError('password_protected')
            if ocr and (b'traineddata' in message or b'failed loading language' in message):
                raise DocumentError('ocr_unavailable')
            raise DocumentError('ocr_failed' if ocr else 'invalid_pdf')
        if out.tell() > MAX_OUTPUT:
            raise DocumentError('oversized_document')
        out.seek(0)
        return out.read().decode('utf-8', errors='replace')


def image_size(data):
    # Reject non-images (including Tesseract file lists) before decoding pixels.
    if data.startswith(b'\x89PNG\r\n\x1a\n') and len(data) >= 24 and data[12:16] == b'IHDR':
        return struct.unpack('>II', data[16:24])
    if data.startswith(b'\xff\xd8'):
        stream = io.BytesIO(data[2:])
        while stream.read(1) == b'\xff':
            marker = stream.read(1)
            while marker == b'\xff':
                marker = stream.read(1)
            size = int.from_bytes(stream.read(2), 'big')
            if size < 2 or marker in (b'\xda', b'\xd9'):
                break
            if marker in (b'\xc0', b'\xc1', b'\xc2', b'\xc3'):
                header = stream.read(5)
                if len(header) == 5:
                    height, width = struct.unpack('>HH', header[1:])
                    return width, height
                break
            stream.seek(size - 2, 1)
    raise DocumentError('invalid_image')


def recognize(data, deadline):
    width, height = image_size(data)
    if not width or not height or width * height > MAX_PIXELS or max(width, height) > 16000:
        raise DocumentError('oversized_document')
    tsv = command(['tesseract', 'stdin', 'stdout', '-l', 'eng', '--psm', '6', 'tsv'],
                  deadline, data=data)
    lines = {}
    scores = []
    for row in csv.DictReader(io.StringIO(tsv), delimiter='\t', quoting=csv.QUOTE_NONE):
        if row.get('level') != '5' or not (row.get('text') or '').strip():
            continue
        key = (row['block_num'], row['par_num'], row['line_num'])
        lines.setdefault(key, []).append(row['text'])
        try:
            confidence = float(row['conf'])
        except (TypeError, ValueError):
            continue
        if math.isfinite(confidence) and 0 <= confidence <= 100:
            scores.append(confidence)
    return ('\n'.join(' '.join(words) for words in lines.values()),
            round(sum(scores) / len(scores), 2) if scores else None)


def pdf_layout(path, deadline):
    info = command(['pdfinfo', path], deadline)
    match = re.search(r'^Pages:\s+(\d+)', info, re.M)
    if not match or not int(match[1]):
        raise DocumentError('invalid_pdf')
    count = int(match[1])
    if count > MAX_PAGES:
        raise DocumentError('oversized_document')
    # A readable header can conceal a scanned body on the same page.
    images = set()
    for line in command(['pdfimages', '-list', path], deadline).splitlines():
        cols = line.split()
        if len(cols) >= 5 and cols[0].isdigit() and cols[2] == 'image':
            pixels = int(cols[3]) * int(cols[4])
            if pixels > MAX_PIXELS:
                raise DocumentError('oversized_document')
            if pixels >= 150_000:
                images.add(int(cols[0]))
    return count, images


def extract_page(path, number, is_pdf, has_image, temp, deadline):
    native = ''
    original_issues = []
    args = ['-f', str(number), '-l', str(number)]
    if is_pdf:
        try:
            native = command(['pdftotext', *args, '-enc', 'UTF-8', path, '-'], deadline).strip()
            original_issues = quality(native)
        except DocumentError as exc:
            original_issues = [str(exc)]
    selected = native
    method = 'poppler'
    issues = list(original_issues)
    ocr_text = ''
    confidence = None
    if not is_pdf or original_issues or has_image:
        try:
            if is_pdf:
                prefix = temp / str(number)
                command(['pdftoppm', *args, '-singlefile', '-scale-to', '2400',
                         '-png', path, str(prefix)], deadline)
                data = prefix.with_suffix('.png').read_bytes()
            else:
                data = Path(path).read_bytes()
            ocr_text, confidence = recognize(data, deadline)
            issues = quality(ocr_text)
            if ocr_text and (confidence is None or confidence < MIN_CONFIDENCE):
                issues.append('low_confidence')
            method = 'tesseract'
            selected = ocr_text
            if has_image and native and not original_issues:
                method = 'mixed'
                known = re.sub(r'\W+', '', native.casefold())
                extra = [line for line in ocr_text.splitlines()
                         if re.sub(r'\W+', '', line.casefold()) not in known]
                selected = '\n'.join([native, *extra]) if not issues else native
            elif issues:
                selected = ''
        except DocumentError as exc:
            if str(exc) == 'oversized_document':
                raise
            issues = [str(exc)]
            method = 'poppler' if native else 'tesseract'
            selected = native if not original_issues else ''
    meta = dict(pageNumber=number, method=method, nativeIndicators=original_issues,
                qualityIndicators=issues, ocrConfidence=confidence,
                processingFlags=['uncertain_extraction'] if issues else [],
                manualReviewRequired=bool(issues))
    return dict(metadata=meta, nativeText=native, ocrText=ocr_text, selectedText=selected)


def document(path):
    size = path.stat().st_size
    if size > MAX_BYTES:
        raise DocumentError('oversized_document')
    if not size:
        raise DocumentError('empty_document')
    deadline = time.monotonic() + DOCUMENT_SECONDS
    pdf = path.suffix.lower() == '.pdf'
    name = str(path.resolve())
    count, images = pdf_layout(name, deadline) if pdf else (1, set())
    with TemporaryDirectory() as temp:
        pages = [extract_page(name, n, pdf, n in images, Path(temp), deadline)
                 for n in range(1, count + 1)]
    text = '\n'.join(p['selectedText'] for p in pages if p['selectedText'])
    if not text:
        for p in pages:
            for code in p['metadata']['qualityIndicators']:
                if code in ('ocr_timeout', 'ocr_unavailable', 'ocr_failed', 'document_timeout',
                            'poppler_unavailable', 'invalid_image', 'invalid_pdf'):
                    raise DocumentError(code)
    return dict(resume=text, source='pdf' if pdf else 'image', file=path.name,
                _documentDigest=hashlib.sha256(path.read_bytes()).hexdigest(), _pages=pages)
