"""Generate fictional document fixtures and run real Poppler and Tesseract in isolation."""
from contextlib import closing
import json
import shutil
import sqlite3
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import documents
from intake import run

NATIVE = 'Built reliable Java services for shipment tracking and reporting.'
SCAN = 'Developed Python applications for warehouse inventory management.'
BROKEN = 'De ve lo pe d sy st em s fo r or de r tr ac ki ng'


def stream(data, attrs=b''):
    return b'<< ' + attrs + b' /Length %d >>\nstream\n' % len(data) + data + b'\nendstream'


def pdf(path, pages):
    """Minimal PDF writer for a text layer, a raster layer or both on each page."""
    objects = [b'<< /Type /Catalog /Pages 2 0 R >>', b'',
               b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    kids = []
    for text, image in pages:
        resources = b'/Font << /F1 3 0 R >>'
        content = b''
        if image:
            width, height = documents.image_size(image)
            objects.append(stream(image, b'/Type /XObject /Subtype /Image /Filter /DCTDecode '
                                  b'/ColorSpace /DeviceRGB /BitsPerComponent 8 /Width %d /Height %d'
                                  % (width, height)))
            resources += b' /XObject << /Scan %d 0 R >>' % len(objects)
            content += b'q 612 0 0 792 0 -120 cm /Scan Do Q\n'
        if text:
            # An invisible broken text layer over a scan should trigger OCR.
            render = 3 if image and text == BROKEN else 0
            content += b'BT /F1 16 Tf %d Tr 36 700 Td (%s) Tj ET' % (render, text.encode())
        objects.append(stream(content))
        objects.append(b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] '
                       b'/Resources << %s >> /Contents %d 0 R >>' % (resources, len(objects)))
        kids.append(b'%d 0 R' % len(objects))
    objects[1] = b'<< /Type /Pages /Kids [%s] /Count %d >>' % (b' '.join(kids), len(pages))
    data = bytearray(b'%PDF-1.4\n')
    offsets = []
    for i, item in enumerate(objects, 1):
        offsets.append(len(data))
        data.extend(b'%d 0 obj\n%s\nendobj\n' % (i, item))
    start = len(data)
    data.extend(b'xref\n0 %d\n0000000000 65535 f \n' % (len(objects)+1))
    for offset in offsets:
        data.extend(b'%010d 00000 n \n' % offset)
    data.extend(b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'
                % (len(objects)+1, start))
    path.write_bytes(data)


def fixtures(root):
    pdf(root/'normal.pdf', [(NATIVE, None)])
    pdf(root/'raster-source.pdf', [(SCAN, None)])
    for fmt in ['png', 'jpeg']:
        subprocess.run(['pdftoppm', '-singlefile', '-r', '180', '-'+fmt,
                        root/'raster-source.pdf', root/'resume'], check=True)
    shutil.copy(root/'resume.jpg', root/'resume.jpeg')
    image = (root/'resume.jpg').read_bytes()
    pdf(root/'scan.pdf', [('', image)])
    pdf(root/'multi.pdf', [(NATIVE, None), ('', image), (NATIVE, image)])
    pdf(root/'damaged.pdf', [(BROKEN, image)])
    pdf(root/'fragments.pdf', [(BROKEN, None)])
    pdf(root/'blank.pdf', [('', None)])
    (root/'corrupt.pdf').write_bytes(b'%PDF-1.4\ntruncated')
    (root/'empty.pdf').touch()
    (root/'other.doc').write_text('unsupported')
    with (root/'large.pdf').open('wb') as f:
        f.truncate(documents.MAX_BYTES + 1)


class DocumentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp.name)
        cls.addClassCleanup(cls.temp.cleanup)
        fixtures(cls.root)

    def test_real_documents(self):
        names = ['normal.pdf', 'scan.pdf', 'multi.pdf', 'damaged.pdf', 'fragments.pdf',
                 'blank.pdf', 'resume.png', 'resume.jpg', 'resume.jpeg']
        folder = self.root/'results'
        groups, errors = run([self.root/n for n in names], folder)
        self.assertEqual(errors, [])
        self.assertEqual(len(groups), len(names))
        with closing(sqlite3.connect(folder/'applications.db')) as db:
            rows = {v['file']: ('A-'+k[:16], v) for k, data in db.execute(
                'SELECT key,data FROM submissions') for v in [json.loads(data)]}
        versions = {g['id']: g['versions'][0] for g in groups}
        for name in names:
            key, private = rows[name]
            v = versions[key]
            pages = v['extractionPages']
            methods = [p['method'] for p in pages]
            print(name, methods, [(p['ocrConfidence'], p['qualityIndicators']) for p in pages])
            self.assertEqual([p['pageNumber'] for p in pages], list(range(1, len(pages)+1)))
            self.assertTrue(all(p['sourceRef'] == 'doc-'+key[2:] for p in pages))
            if name == 'normal.pdf':
                self.assertEqual(methods, ['poppler'])
                self.assertEqual(v['evidenceExcerpt'], NATIVE)
                self.assertIsNone(pages[0]['ocrConfidence'])
            elif name in ('blank.pdf', 'fragments.pdf'):
                self.assertTrue(pages[0]['manualReviewRequired'])
                self.assertIn('manual_review', v['flags'])
                self.assertIn('check_pdf', v['flags'])
                self.assertFalse(v['evidence'])
            else:
                self.assertIn('Python', v['skills'])
                self.assertNotIn('manual_review', v['flags'])
                self.assertGreaterEqual(pages[-1]['ocrConfidence'], documents.MIN_CONFIDENCE)
                if name == 'multi.pdf':
                    self.assertEqual(methods, ['poppler', 'tesseract', 'mixed'])
                    self.assertIn('Java', v['skills'])
                    self.assertIn('Python', private['_pages'][2]['selectedText'])
                    self.assertEqual(private['_pages'][2]['selectedText'].count('Java'), 1)
                else:
                    self.assertEqual(methods, ['tesseract'])
                if name == 'damaged.pdf':
                    self.assertIn('fragmented_words', pages[0]['nativeIndicators'])
                    self.assertEqual(private['_pages'][0]['nativeText'], BROKEN)
                    self.assertIn('Python', private['_pages'][0]['ocrText'])
        public = (folder/'records.json').read_text()
        for secret in [BROKEN, 'nativeText', 'ocrText', 'resume.jpg', str(self.root)]:
            self.assertNotIn(secret, public)
        self.assertEqual(run([self.root/'scan.pdf'], folder)[0], groups)

    def test_failures_do_not_stop_batch(self):
        names = ['corrupt.pdf', 'empty.pdf', 'large.pdf', 'other.doc', 'normal.pdf']
        groups, errors = run([self.root/n for n in names], self.root/'errors')
        self.assertEqual(len(groups), 1)
        self.assertEqual([e[2] for e in errors], ['invalid_pdf', 'empty_document',
                         'oversized_document', 'unsupported file format'])
        with patch.dict('os.environ', PATH=''):
            _, failures = run([self.root/'resume.png', self.root/'normal.pdf'], self.root/'missing')
            self.assertEqual([e[2] for e in failures], ['ocr_unavailable', 'poppler_unavailable'])
        with patch.object(documents, 'OCR_SECONDS', .0001):
            groups, errors = run([self.root/'resume.jpg', self.root/'multi.pdf',
                                  self.root/'normal.pdf'], self.root/'timeout')
            self.assertEqual(errors[0][2], 'ocr_timeout')
            self.assertEqual(len(groups), 2)
            partial = next(g for g in groups if 'manual_review' in g['flags'])
            self.assertIn('Java', partial['skills'])
            self.assertIn('ocr_timeout', partial['versions'][0]['extractionPages'][1]['qualityIndicators'])

    def test_password_protected(self):
        try:
            from pypdf import PdfWriter
        except ImportError:
            self.skipTest("Install python3-pypdf to build the encrypted PDF fixture")
        locked = self.root/'locked.pdf'
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        writer.encrypt('fictional-test')
        writer.write(str(locked))
        groups, errors = run([locked, self.root/'normal.pdf'], self.root/'protected')
        self.assertEqual(errors, [['locked.pdf', 1, 'password_protected']])
        self.assertEqual(len(groups), 1)

    def test_dates_and_reserved_metadata(self):
        source = self.root/'dates.json'
        source.write_text(json.dumps([
            dict(id='X0', submitted='2024-02-30'),
            dict(id='X1', _pages=[{}]),
            dict(id='X2', submitted='2024-02-29', resume='Go'),
        ]))
        folder = self.root/'dates'
        groups, errors = run([source], folder)
        self.assertEqual(len(errors), 2)
        self.assertEqual(groups[0]['versions'][0]['submitted'], '2024-02-29')
        self.assertEqual(groups[0]['skills'], ['Go'])
        with closing(sqlite3.connect(folder/'applications.db')) as db:
            self.assertEqual(json.loads(db.execute('SELECT data FROM submissions').fetchone()[0])
                             ['submitted'], '2024-02-29')

    def test_indicators(self):
        for text, code in [('', 'empty'), ('Java', 'short_text'), (BROKEN, 'fragmented_words'),
                           (NATIVE + '\ufffd', 'invalid_unicode'), ('&^*@' * 15, 'abnormal_distribution'),
                           ('ZZZZZZ' * 10, 'unreadable')]:
            self.assertIn(code, documents.quality(text))
        self.assertIn('fragmented_words', documents.quality(
            'ENGINEERING EXPERIENCE web plat form ser vice 20 21 - pres ent'))
        self.assertEqual(documents.quality(NATIVE), [])
        with patch.object(documents, 'recognize', return_value=(SCAN, 42.0)):
            result = documents.document(self.root/'resume.png')
            self.assertTrue(result['_pages'][0]['metadata']['manualReviewRequired'])
            self.assertEqual(result['resume'], '')


if __name__ == '__main__':
    unittest.main(verbosity=2)
