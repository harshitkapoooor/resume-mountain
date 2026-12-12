from tempfile import TemporaryDirectory
import json
from intake import ROOT, Path, experience, run


def make_pdf(path):
    text = b'BT /F1 12 Tf 30 700 Td (Built a Spring Boot service in Java for tracking orders.) Tj ET'
    objects = [b'<< /Type /Catalog /Pages 2 0 R >>',
               b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
               b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
               b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
               b'<< /Length %d >>\nstream\n'%len(text) + text + b'\nendstream']
    pdf = b'%PDF-1.4\n'
    offsets = []
    for index, obj in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += b'%d 0 obj\n'%index + obj + b'\nendobj\n'
    start = len(pdf)
    pdf += b'xref\n0 6\n0000000000 65535 f \n'
    for offset in offsets:
        pdf += b'%010d 00000 n \n'%offset
    path.write_bytes(pdf + b'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'%start)


with TemporaryDirectory() as folder:
    root = Path(folder)
    samples = [ROOT/'sample.json']
    first, errors = run(samples, root)
    assert not errors and len(first)==7
    assert run(samples, root)[0] == first
    assert first[1]['statedBackendExperienceMonths']==60
    assert first[2]['versions'][0]['salaryBand']=='above'
    assert first[3]['versions'][0]['evidence'][0]['source']=='cover'
    assert 'conflicting_experience' in first[4]['flags'] and len(first[4]['versions'])==2
    assert 'missing_cv' in first[5]['flags']
    assert experience([('2020-01','2020-06'),('2020-04','2020-12')])==12
    pdf, bad, table = root/'text.pdf', root/'bad.pdf', root/'test.csv'
    make_pdf(pdf)
    bad.write_bytes(b'broken')
    table.write_text('id,resume,expectedLpa\nZ,"Java, SQL",24\nX,Go,invalid\n')
    batch, errors = run([bad,pdf,table], root/'mixed')
    assert len(errors)==2 and len(batch)==2, errors
    assert 'Java' in batch[0]['skills'] and batch[1]['versions'][0]['salaryBand']=='within'
    large = root/'large.json'
    large.write_text(json.dumps([dict(id=f'T{i}',resume='Built Java services') for i in range(612)]))
    assert len(run([large], root/'scale')[0])==612
    print('All checks passed')
